package com.macro.mall.incentive.service;

import com.macro.mall.common.exception.BusinessException;
import com.macro.mall.entity.Massagist;
import com.macro.mall.incentive.calc.IncentiveMath;
import com.macro.mall.incentive.calc.TrainingCertificationPolicy;
import com.macro.mall.incentive.dto.AssessmentSubmitRequest;
import com.macro.mall.incentive.dto.AssessmentSubmitResult;
import com.macro.mall.incentive.entity.MassagistTrainingAssessment;
import com.macro.mall.incentive.entity.TrainingProjectConfig;
import com.macro.mall.incentive.mapper.MassagistTrainingAssessmentMapper;
import com.macro.mall.service.MassagistService;
import com.macro.mall.service.impl.OssServiceImpl;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * 内训师提交认证。认证判断与写入串行化到被认证疗愈师行，避免两位内训师同时提交时重复认证。
 */
@Service
public class TrainingAssessmentService {

    /** 单次认证最多附带的现场证明照片数量。 */
    public static final int MAX_PROOF_PHOTOS = 6;

    @Autowired
    private TrainingTeamCertProperties properties;

    @Autowired
    private IncentiveAccessService accessService;

    @Autowired
    private IncentiveConfigService configService;

    @Autowired
    private MassagistService massagistService;

    @Autowired
    private MassagistTrainingAssessmentMapper assessmentMapper;

    @Autowired
    private TrainingCertificationService certificationService;

    @Autowired
    private OssServiceImpl ossService;

    @Transactional(rollbackFor = Exception.class)
    public AssessmentSubmitResult submit(AssessmentSubmitRequest request) {
        Massagist trainer = accessService.requireTrainer();
        if (request == null || request.getMassagistId() == null
                || request.getProjectKey() == null || request.getProjectKey().trim().isEmpty()
                || request.getAssessDate() == null || request.getResult() == null) {
            throw new BusinessException("疗愈师、项目、认证日期和结果不能为空");
        }
        if (request.getResult() != 0 && request.getResult() != 1) {
            throw new BusinessException("认证结果不正确");
        }
        if (request.getMassagistId().equals(trainer.getId())) {
            throw new BusinessException("不能给自己做认证");
        }
        LocalDate today = LocalDate.now();
        LocalDate earliest = today.minusDays(properties.backfillDays());
        if (request.getAssessDate().isAfter(today)) {
            throw new BusinessException("认证日期不能晚于今天");
        }
        if (request.getAssessDate().isBefore(earliest)) {
            throw new BusinessException("最多补记" + properties.backfillDays() + "天内的认证");
        }
        String remark = request.getRemark() == null ? null : request.getRemark().trim();
        if (remark != null && remark.length() > 500) {
            throw new BusinessException("备注不能超过500个字符");
        }
        String proofPhotos = normalizeProofPhotos(request.getProofPhotos());

        // 盲考：可认证任意门店的合作中疗愈师，不能套门店作用域（trainer 已通过 requireTrainer 鉴权）。
        Massagist target = massagistService.getByIdAcrossShops(request.getMassagistId());
        if (target == null) {
            throw new BusinessException("疗愈师档案不存在");
        }
        if (Integer.valueOf(0).equals(target.getStatus())) {
            throw new BusinessException("该疗愈师已结束合作，不能认证");
        }

        String projectKey = request.getProjectKey().trim();
        TrainingProjectConfig project = configService.bundleForMonth(IncentiveMath.currentMonth())
                .getTrainingProjects().stream()
                .filter(p -> projectKey.equals(p.getProjectKey())
                        && Integer.valueOf(1).equals(p.getEnabled()))
                .findFirst().orElse(null);
        if (project == null) {
            throw new BusinessException("培训项目不存在或已停用");
        }

        // 认证判断、防重与写入必须串行化到同一目标。
        assessmentMapper.lockMassagist(target.getId());
        // 先判锁定再判防重：已认证是终态，避免刚通过的内训师重试时收到“请勿重复提交”的误导提示。
        if (certificationService.findByTargetAndProject(target.getId(), projectKey) != null) {
            throw new BusinessException("该疗愈师该项目已认证，无需再认证");
        }
        if (assessmentMapper.countRecent(trainer.getId(), target.getId(), projectKey,
                LocalDateTime.now().minusMinutes(properties.duplicateMinutes())) > 0) {
            throw new BusinessException("刚刚已提交过该疗愈师的认证，请勿重复提交");
        }

        MassagistTrainingAssessment row = new MassagistTrainingAssessment();
        row.setMassagistId(target.getId());
        row.setShopId(target.getShopId());
        row.setProjectKey(project.getProjectKey());
        row.setProjectName(project.getProjectName());
        row.setAssessDate(request.getAssessDate());
        row.setResult(request.getResult());
        row.setTrainerMassagistId(trainer.getId());
        row.setTrainerName(trainer.getName());
        row.setTrainerShopId(trainer.getShopId());
        row.setTrainerAdminId(accessService.currentAdmin().getId());
        row.setRemark(remark);
        row.setProofPhotos(proofPhotos);
        row.setSubmittedAt(LocalDateTime.now());
        row.setVoided(0);
        row.setCreateTime(LocalDateTime.now());
        assessmentMapper.insert(row);

        List<TrainingCertificationPolicy.Vote> votes = new ArrayList<>();
        for (MassagistTrainingAssessment vote : assessmentMapper.latestVotes(target.getId(), projectKey)) {
            votes.add(new TrainingCertificationPolicy.Vote(vote.getTrainerMassagistId(), vote.getResult(),
                    vote.getAssessDate(), vote.getSubmittedAt(), vote.getId()));
        }
        TrainingCertificationPolicy.Decision decision = new TrainingCertificationPolicy().evaluate(votes);

        AssessmentSubmitResult result = new AssessmentSubmitResult();
        result.setProjectKey(project.getProjectKey());
        result.setProjectName(project.getProjectName());
        if (decision.isCertified()) {
            certificationService.certifyTeam(target, project, decision,
                    accessService.currentAdmin().getId(), accessService.currentOperatorName());
            result.setCertified(true);
            result.setMessage("已记录，该项目已完成三人认证");
        } else {
            result.setMessage("已记录本次认证");
        }
        return result;
    }

    /**
     * 现场证明照片只接受本系统 OSS 预签名返回的 key（不含协议头），最多 {@link #MAX_PROOF_PHOTOS} 张，逗号拼接存储。
     * 建议每票必带一张，便于前台据此核对现场身份；不强制是因为历史流水没有照片。
     */
    private String normalizeProofPhotos(List<String> photos) {
        if (photos == null || photos.isEmpty()) {
            return null;
        }
        Set<String> keys = new LinkedHashSet<>();
        for (String photo : photos) {
            String key = photo == null ? null : photo.trim();
            if (key == null || key.isEmpty()) {
                continue;
            }
            // 只落 OSS key：既挡掉外链图片，也避免把临时签名 URL 存进库。
            if (!ossService.isManagedKey(key)) {
                throw new BusinessException("现场证明照片地址不正确，请重新上传");
            }
            keys.add(key);
        }
        if (keys.size() > MAX_PROOF_PHOTOS) {
            throw new BusinessException("现场证明照片最多" + MAX_PROOF_PHOTOS + "张");
        }
        return keys.isEmpty() ? null : String.join(",", keys);
    }
}

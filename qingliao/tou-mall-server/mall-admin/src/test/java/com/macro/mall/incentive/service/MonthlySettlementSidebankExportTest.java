package com.macro.mall.incentive.service;

import com.macro.mall.entity.Massagist;
import com.macro.mall.incentive.entity.MonthlySettlement;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.math.BigDecimal;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class MonthlySettlementSidebankExportTest {

    @Test
    void writesTemplateLayoutAndTherapistProfileFields() throws Exception {
        MonthlySettlement row = new MonthlySettlement();
        row.setMassagistId(7L);
        row.setMassagistName("张测试");
        row.setNet(new BigDecimal("10631"));
        Massagist profile = new Massagist();
        profile.setRealName("张测试");
        profile.setSfzCard("51101119981104782x");
        profile.setBankCard("6217003800039560077");
        profile.setPhone("15282111287");
        Map<Long, Massagist> profiles = new HashMap<>();
        profiles.put(7L, profile);

        byte[] bytes = MonthlySettlementService.writeSidebankWorkbook("Full愈1222",
                Collections.singletonList(row), profiles);

        try (Workbook wb = WorkbookFactory.create(new ByteArrayInputStream(bytes))) {
            Sheet sheet = wb.getSheet("Sheet1");
            assertTrue(sheet.getRow(0).getCell(0).getStringCellValue().contains("商户订单号纯数字并且唯一"));
            assertEquals("商户批次号（非必填）", sheet.getRow(1).getCell(0).getStringCellValue());
            assertEquals("Full愈1222", sheet.getRow(1).getCell(1).getStringCellValue());
            Row header = sheet.getRow(3);
            assertEquals("商户订单号（非必填）", header.getCell(0).getStringCellValue());
            assertEquals("任务ID（条件必填）", header.getCell(1).getStringCellValue());
            assertEquals("收款人姓名（必填）", header.getCell(2).getStringCellValue());
            assertEquals("身份证号（必填）", header.getCell(3).getStringCellValue());
            assertEquals("收款账号（条件必填）", header.getCell(4).getStringCellValue());
            assertEquals("付款金额（元，必填）", header.getCell(5).getStringCellValue());
            assertEquals("手机号（必填）", header.getCell(6).getStringCellValue());
            assertEquals("备注（非必填）", header.getCell(7).getStringCellValue());
            assertEquals("自定义备注（非必填）", header.getCell(8).getStringCellValue());

            Row data = sheet.getRow(4);
            assertEquals("", data.getCell(0).getStringCellValue());
            assertEquals("", data.getCell(1).getStringCellValue());
            assertEquals("张测试", data.getCell(2).getStringCellValue());
            assertEquals("51101119981104782X", data.getCell(3).getStringCellValue());
            assertEquals("6217003800039560077", data.getCell(4).getStringCellValue());
            assertEquals(10631d, data.getCell(5).getNumericCellValue(), 0.001d);
            assertEquals("0.00", data.getCell(5).getCellStyle().getDataFormatString());
            assertEquals("15282111287", data.getCell(6).getStringCellValue());
            assertEquals("", data.getCell(7).getStringCellValue());
            assertEquals("", data.getCell(8).getStringCellValue());
        }
    }

    @Test
    void leavesOptionalColumnsBlankForEveryRow() throws Exception {
        MonthlySettlement a = new MonthlySettlement();
        a.setMassagistId(1L);
        a.setNet(new BigDecimal("100.00"));
        MonthlySettlement b = new MonthlySettlement();
        b.setMassagistId(2L);
        b.setNet(new BigDecimal("100.00"));
        Massagist p = new Massagist();
        p.setRealName("李测试");
        p.setSfzCard("110101199001011234");
        p.setBankCard("6222000000000000001");
        p.setPhone("13800000000");
        Map<Long, Massagist> profiles = new HashMap<>();
        profiles.put(1L, p);
        profiles.put(2L, p);
        byte[] bytes = MonthlySettlementService.writeSidebankWorkbook("B",
                Arrays.asList(a, b), profiles);
        try (Workbook wb = WorkbookFactory.create(new ByteArrayInputStream(bytes))) {
            Sheet sheet = wb.getSheet("Sheet1");
            for (int r = 4; r <= 5; r++) {
                Row data = sheet.getRow(r);
                assertEquals("", data.getCell(0).getStringCellValue());
                assertEquals("", data.getCell(7).getStringCellValue());
                assertEquals("", data.getCell(8).getStringCellValue());
            }
        }
    }
}

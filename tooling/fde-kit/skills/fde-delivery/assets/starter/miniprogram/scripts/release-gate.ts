import { readFileSync } from 'node:fs'
import { resolveMiniApi } from '../../src/core/mini-env.js'
const deployment = JSON.parse(readFileSync('src/deployment.json', 'utf8'))
const manifest = JSON.parse(readFileSync('src/manifest.json', 'utf8'))
if (!/^wx[a-f0-9]{16}$/.test(manifest['mp-weixin'].appid)) throw new Error('禁止发布：须配置客户自己的微信 appid')
if (!deployment.legalApproved || !deployment.privacyText || !deployment.termsText || !deployment.privacyVersion) throw new Error('禁止发布：缺少经运营方确认的隐私说明与服务条款')
resolveMiniApi(true, 'release', deployment)
resolveMiniApi(true, 'trial', deployment)
console.log('配置门禁通过；仍须目标环境接口、微信隐私配置和真机验收，不能将配置通过视为上线授权。')

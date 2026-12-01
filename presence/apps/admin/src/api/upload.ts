import service from './request'

/**
 * 服务端代传文件上传（图片/PDF/Word 等）
 * 后端接口：POST /api/v1/upload/server  form-data: file, dir
 * 返回：{ key, url }
 */
export async function uploadFile(file: File | Blob, dir = 'common'): Promise<{ key: string; url: string }> {
  const form = new FormData()
  form.append('file', file, (file as File).name || 'upload')
  form.append('dir', dir)
  const res: any = await service.request({
    method: 'POST',
    url: '/upload/server',
    data: form,
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60000,
  })
  return res
}

export interface UploadPolicy {
  host: string
  key: string
  policy: string
  signature: string
  OSSAccessKeyId: string
  expire: number
}

/** 获取 OSS 直传签名（screen 目录由服务端校验扩展名与体积上限） */
export async function getUploadPolicy(dir: string, filename: string, maxSizeMB: number): Promise<UploadPolicy> {
  return service.request({ method: 'POST', url: '/upload/policy', data: { dir, filename, maxSizeMB } })
}

/** 浏览器直传 OSS（PostObject），返回对象 key */
export function uploadToOss(policy: UploadPolicy, file: File, onProgress?: (percent: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData()
    form.append('key', policy.key)
    form.append('OSSAccessKeyId', policy.OSSAccessKeyId)
    form.append('policy', policy.policy)
    form.append('signature', policy.signature)
    form.append('success_action_status', '200')
    form.append('file', file)
    const xhr = new XMLHttpRequest()
    xhr.open('POST', policy.host, true)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve()
      else reject(new Error(`上传失败（${xhr.status}）`))
    }
    xhr.onerror = () => reject(new Error('上传网络错误'))
    xhr.send(form)
  })
}

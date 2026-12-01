/** 门店大屏素材白名单：图片 ≤20MB、视频 ≤500MB（客户端直传前与服务端签名双重校验） */
const IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'gif']
const VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm']

export interface ScreenUploadRule {
  type: 'IMAGE' | 'VIDEO'
  maxSizeMB: number
}

export function classifyScreenUpload(filename: string): ScreenUploadRule | null {
  const ext = String(filename).split('.').pop()?.toLowerCase() ?? ''
  if (IMAGE_EXTENSIONS.includes(ext)) return { type: 'IMAGE', maxSizeMB: 20 }
  if (VIDEO_EXTENSIONS.includes(ext)) return { type: 'VIDEO', maxSizeMB: 500 }
  return null
}
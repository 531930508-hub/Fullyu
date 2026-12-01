import { classifyScreenUpload } from '../src/common/storage/screen-media.util'

describe('classifyScreenUpload', () => {
  it('图片扩展名返回 IMAGE 与 20MB 上限', () => {
    expect(classifyScreenUpload('a.JPG')).toEqual({ type: 'IMAGE', maxSizeMB: 20 })
    expect(classifyScreenUpload('poster.webp')).toEqual({ type: 'IMAGE', maxSizeMB: 20 })
  })
  it('视频扩展名返回 VIDEO 与 500MB 上限', () => {
    expect(classifyScreenUpload('promo.mp4')).toEqual({ type: 'VIDEO', maxSizeMB: 500 })
    expect(classifyScreenUpload('a.mov')).toEqual({ type: 'VIDEO', maxSizeMB: 500 })
  })
  it('不支持的类型返回 null', () => {
    expect(classifyScreenUpload('a.exe')).toBeNull()
    expect(classifyScreenUpload('a')).toBeNull()
  })
})
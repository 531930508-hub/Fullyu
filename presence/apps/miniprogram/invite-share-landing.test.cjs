const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.join(__dirname, 'src')
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')

test('邀请分享路径可携带邀请人已报名课程', () => {
  const api = read('api/brandMember.ts')
  assert.match(api, /export function inviteSharePath\(code: string, courseId\?: string\)/)
  assert.match(api, /courseId=\$\{encodeURIComponent\(courseId\)\}/)
})

test('邀请人只分享已付款未开课的在读课程，并可多节切换', () => {
  const page = read('pages/brand-member/index.vue')
  assert.match(page, /order\.orderType !== 'COURSE' \|\| order\.status !== 'PAID'/)
  assert.match(page, /:data-course="selectedShareCourse\?\.id \|\| ''"/)
  assert.match(page, /res\?\.target\?\.dataset\?\.course/)
  assert.match(page, /inviteSharePath\(code, courseId \|\| undefined\)/)
  assert.match(page, /<picker v-if="shareCourses\.length > 1"/)
})

test('邀请落地页直接展示邀请人课程并跳转课程详情', () => {
  const page = read('pages/share-landing/index.vue')
  assert.match(page, /const courseId = readQueryValue\(query\?\.courseId\)/)
  assert.match(page, /getCourseDetail\(brandCourseId\.value, \{ silent: true \}\)/)
  assert.match(page, /if \(brandCourse\.value\) \{\s*uni\.navigateTo\(\{ url: `\/pages\/course-detail\/index\?id=\$\{encodeURIComponent\(brandCourse\.value\.id\)\}` \}\)/)
  assert.match(page, /function goCourses\(\) \{\s*uni\.switchTab\(\{ url: '\/pages\/index\/index' \}\)/)
  assert.match(page, /goLoginFor\(inviteSharePath\(brandCode\.value, brandCourseId\.value \|\| undefined\)\)/)
  assert.match(page, /UNAVAILABLE_COURSE_PHASES/)
})

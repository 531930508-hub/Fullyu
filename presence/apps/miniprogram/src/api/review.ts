/** 评价相关 API */
import { get, post } from '@/utils/request'

export interface DimensionScores { dimensions: Array<{ key: string; label: string }>; scores: Record<string, number>; average: number }

export interface MyReview {
  id: string
  courseId: string
  rating: number
  dimensionScores?: DimensionScores | null
  content?: string | null
  createdAt: string
  course?: { id: string; title: string; coverImage?: string }
}

export interface TrainerReviewsResult {
  count: number
  avgRating: number
  reviews: Array<{
    id: string
    rating: number
    content?: string | null
    createdAt: string
    user?: { nickname?: string; avatar?: string }
    course?: { title?: string }
  }>
}

/** 提交课程评价（需已报名该课程） */
export function submitReview(body: { courseId: string; dimensionVersion: string; scores: Record<string, number>; content?: string }) {
  return post('/reviews', body)
}

export interface ReviewDimensions { id: string; dimensions: Array<{ key: string; label: string }> }
export function getReviewDimensions() { return get<ReviewDimensions>('/reviews/dimensions', undefined, { auth: false }) }

/** 我的评价列表 */
export function listMyReviews() {
  return get<MyReview[]>('/reviews/mine')
}

/** 导师评价与评分（公开） */
export function getTrainerReviews(trainerId: string) {
  return get<TrainerReviewsResult>(`/reviews/trainer/${trainerId}`, undefined, { auth: false })
}

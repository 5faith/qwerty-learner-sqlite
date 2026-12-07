import type { ReviewRecord } from '@/utils/db/record'
import { putWordReviewRecord } from '@/utils/db/review-record'
import { atomWithSettingsStorage } from '@/utils/settings'
import { atom } from 'jotai'

type TReviewInfoAtomData = {
  isReviewMode: boolean
  reviewRecord: ReviewRecord | undefined
}

export function reviewInfoAtom(initialValue: TReviewInfoAtomData) {
  const storageAtom = atomWithSettingsStorage('reviewModeInfo', initialValue)

  return atom(
    (get) => {
      return get(storageAtom)
    },
    (get, set, updater: TReviewInfoAtomData | ((oldValue: TReviewInfoAtomData) => TReviewInfoAtomData)) => {
      const newValue = typeof updater === 'function' ? updater(get(storageAtom)) : updater

      // 将复习进度同步到数据库
      if (newValue.reviewRecord?.id) {
        putWordReviewRecord(newValue.reviewRecord).catch((error) => console.error('[db] 保存复习记录失败', error))
      }
      set(storageAtom, newValue)
    },
  )
}

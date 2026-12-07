import type { IChapterRecord, IWordRecord, LetterMistakes } from './record'
import { ChapterRecord, WordRecord } from './record'
import { TypingContext, TypingStateActionType } from '@/pages/Typing/store'
import type { TypingState } from '@/pages/Typing/store/type'
import { currentChapterAtom, currentDictIdAtom, isReviewModeAtom } from '@/store'
import { apiRequest } from '@/utils/api'
import { useAtomValue } from 'jotai'
import { useCallback, useContext } from 'react'

export type WordRecordQuery = {
  dict?: string
  chapter?: number | null
  wrongCountAbove?: number
  timeStampFrom?: number
  timeStampTo?: number
  orderBy?: 'timeStamp' | 'id'
  limit?: number
}

export type ChapterRecordQuery = {
  dict?: string
  chapter?: number | null
}

function buildQuery(params: Record<string, string | number | null | undefined>): string {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined) return
    search.set(key, value === null ? 'null' : String(value))
  })
  const query = search.toString()
  return query ? `?${query}` : ''
}

export async function getWordRecords(query: WordRecordQuery = {}): Promise<IWordRecord[]> {
  return apiRequest<IWordRecord[]>(`/word-records${buildQuery(query)}`)
}

export async function countWordRecords(query: WordRecordQuery = {}): Promise<number> {
  const { count } = await apiRequest<{ count: number }>(`/word-records/count${buildQuery(query)}`)
  return count
}

export async function addWordRecord(record: IWordRecord): Promise<number> {
  const { id } = await apiRequest<{ id: number }>('/word-records', {
    method: 'POST',
    body: JSON.stringify(record),
  })
  return id
}

export async function deleteWordRecords(word: string, dict: string): Promise<number> {
  const { deleted } = await apiRequest<{ deleted: number }>(`/word-records${buildQuery({ word, dict })}`, {
    method: 'DELETE',
  })
  return deleted
}

export async function getChapterRecords(query: ChapterRecordQuery = {}): Promise<IChapterRecord[]> {
  return apiRequest<IChapterRecord[]>(`/chapter-records${buildQuery(query)}`)
}

export async function countChapterRecords(query: ChapterRecordQuery = {}): Promise<number> {
  const { count } = await apiRequest<{ count: number }>(`/chapter-records/count${buildQuery(query)}`)
  return count
}

export async function addChapterRecord(record: IChapterRecord): Promise<number> {
  const { id } = await apiRequest<{ id: number }>('/chapter-records', {
    method: 'POST',
    body: JSON.stringify(record),
  })
  return id
}

export function useSaveChapterRecord() {
  const currentChapter = useAtomValue(currentChapterAtom)
  const isRevision = useAtomValue(isReviewModeAtom)
  const dictID = useAtomValue(currentDictIdAtom)

  const saveChapterRecord = useCallback(
    (typingState: TypingState) => {
      const {
        chapterData: { correctCount, wrongCount, userInputLogs, wordCount, words, wordRecordIds },
        timerData: { time },
      } = typingState
      const correctWordIndexes = userInputLogs.filter((log) => log.correctCount > 0 && log.wrongCount === 0).map((log) => log.index)

      const chapterRecord = new ChapterRecord(
        dictID,
        isRevision ? -1 : currentChapter,
        time,
        correctCount,
        wrongCount,
        wordCount,
        correctWordIndexes,
        words.length,
        wordRecordIds ?? [],
      )
      addChapterRecord(chapterRecord).catch((error) => console.error('[db] 保存章节记录失败', error))
    },
    [currentChapter, dictID, isRevision],
  )

  return saveChapterRecord
}

export type WordKeyLogger = {
  letterTimeArray: number[]
  letterMistake: LetterMistakes
}

export function useSaveWordRecord() {
  const isRevision = useAtomValue(isReviewModeAtom)
  const currentChapter = useAtomValue(currentChapterAtom)
  const dictID = useAtomValue(currentDictIdAtom)

  const { dispatch } = useContext(TypingContext) ?? {}

  const saveWordRecord = useCallback(
    async ({
      word,
      wrongCount,
      letterTimeArray,
      letterMistake,
    }: {
      word: string
      wrongCount: number
      letterTimeArray: number[]
      letterMistake: LetterMistakes
    }) => {
      const timing = []
      for (let i = 1; i < letterTimeArray.length; i++) {
        const diff = letterTimeArray[i] - letterTimeArray[i - 1]
        timing.push(diff)
      }

      const wordRecord = new WordRecord(word, dictID, isRevision ? -1 : currentChapter, timing, wrongCount, letterMistake)

      let dbID = -1
      try {
        dbID = await addWordRecord(wordRecord)
      } catch (e) {
        console.error(e)
      }
      if (dispatch) {
        dbID > 0 && dispatch({ type: TypingStateActionType.ADD_WORD_RECORD_ID, payload: dbID })
        dispatch({ type: TypingStateActionType.SET_IS_SAVING_RECORD, payload: false })
      }
    },
    [currentChapter, dictID, dispatch, isRevision],
  )

  return saveWordRecord
}

export function useDeleteWordRecord() {
  const deleteWordRecord = useCallback(async (word: string, dict: string) => {
    try {
      const deletedCount = await deleteWordRecords(word, dict)
      return deletedCount
    } catch (error) {
      console.error(`删除单词记录时出错：`, error)
    }
  }, [])

  return { deleteWordRecord }
}

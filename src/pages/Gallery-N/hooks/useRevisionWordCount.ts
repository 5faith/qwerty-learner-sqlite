import { getWordRecords } from '@/utils/db'
import { useEffect, useState } from 'react'

export function useRevisionWordCount(dictID: string) {
  const [wordCount, setWordCount] = useState<number>(0)

  useEffect(() => {
    const fetchWordCount = async () => {
      const count = await getRevisionWordCount(dictID)
      setWordCount(count)
    }

    if (dictID) {
      fetchWordCount()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dictID])

  return wordCount
}

async function getRevisionWordCount(dict: string): Promise<number> {
  const wordCount = await getWordRecords({ dict, wrongCountAbove: 0 }).then((wordRecords) => {
    const res = new Map()
    const reducedRecords = wordRecords.filter((item) => !res.has(item['word'] + item['dict']) && res.set(item['word'] + item['dict'], 1))
    return reducedRecords.length
  })
  return wordCount
}

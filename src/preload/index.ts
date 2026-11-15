/**
 * preload：唯一的跨进程桥。
 *
 * 只暴露白名单方法，渲染进程拿不到 ipcRenderer 本体，
 * 也不能随便 invoke 未注册的通道。
 */
import { contextBridge, ipcRenderer } from 'electron'
import type { AnswerMap, BatchOptions, LexiApi, Pack, Settings } from '@shared/types'

const api: LexiApi = {
  app: {
    info: () => ipcRenderer.invoke('app:info'),
    openDataDir: () => ipcRenderer.invoke('app:openDataDir'),
    quit: () => ipcRenderer.invoke('app:quit'),
    minimize: () => ipcRenderer.invoke('app:minimize'),
    toggleMaximize: () => ipcRenderer.invoke('app:toggleMaximize'),
    isMaximized: () => ipcRenderer.invoke('app:isMaximized')
  },
  library: {
    list: () => ipcRenderer.invoke('library:list'),
    get: (packId: string) => ipcRenderer.invoke('library:get', packId),
    reload: () => ipcRenderer.invoke('library:reload'),
    stations: () => ipcRenderer.invoke('library:stations'),
    remove: (packId: string) => ipcRenderer.invoke('library:remove', packId)
  },
  importer: {
    pickFile: () => ipcRenderer.invoke('importer:pickFile'),
    save: (pack: Pack) => ipcRenderer.invoke('importer:save', pack),
    pickFiles: () => ipcRenderer.invoke('importer:pickFiles'),
    pickFolder: () => ipcRenderer.invoke('importer:pickFolder'),
    importBatch: (token: string, options: BatchOptions) =>
      ipcRenderer.invoke('importer:importBatch', token, options)
  },
  practice: {
    start: (packId: string) => ipcRenderer.invoke('practice:start', packId),
    save: (packId: string, answers: AnswerMap) =>
      ipcRenderer.invoke('practice:save', packId, answers),
    submit: (packId: string, answers: AnswerMap) =>
      ipcRenderer.invoke('practice:submit', packId, answers),
    attempts: (packId: string) => ipcRenderer.invoke('practice:attempts', packId)
  },
  wrong: {
    list: () => ipcRenderer.invoke('wrong:list'),
    setMastered: (questionId: string, mastered: boolean) =>
      ipcRenderer.invoke('wrong:setMastered', questionId, mastered)
  },
  favorite: {
    list: () => ipcRenderer.invoke('favorite:list'),
    toggle: (questionId: string, packId: string) =>
      ipcRenderer.invoke('favorite:toggle', questionId, packId)
  },
  note: {
    list: () => ipcRenderer.invoke('note:list'),
    save: (questionId: string, packId: string, text: string) =>
      ipcRenderer.invoke('note:save', questionId, packId, text)
  },
  stats: {
    overview: () => ipcRenderer.invoke('stats:overview'),
    recent: (limit: number) => ipcRenderer.invoke('stats:recent', limit)
  },
  lexicon: {
    get: () => ipcRenderer.invoke('lexicon:get')
  },
  examWords: {
    get: () => ipcRenderer.invoke('examWords:get')
  },
  words: {
    queue: (mode, exam, limit) => ipcRenderer.invoke('words:queue', mode, exam, limit),
    grade: (word, rating) => ipcRenderer.invoke('words:grade', word, rating),
    spell: (word, input) => ipcRenderer.invoke('words:spell', word, input),
    star: (word) => ipcRenderer.invoke('words:star', word),
    reset: (word) => ipcRenderer.invoke('words:reset', word),
    stats: (exam) => ipcRenderer.invoke('words:stats', exam)
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    save: (next: Settings) => ipcRenderer.invoke('settings:save', next)
  }
}

contextBridge.exposeInMainWorld('api', api)

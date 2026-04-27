import { useState, useEffect, useRef } from 'react'
import { Toaster, toast } from 'sonner'
import { SelectDirectory, StartBatchDownload } from '../wailsjs/go/main/App'
import { EventsOn } from '../wailsjs/runtime/runtime'

interface DownloadItem {
  id: number
  url: string
  progress: number
  status: 'pending' | 'downloading' | 'completed' | 'error' | 'stopped'
  error?: string
  platform: string
}

interface LibraryItem {
  name: string
  path: string
  size: string
  date: string
}

function App() {
  const [outputDir, setOutputDir] = useState('')
  const [downloads, setDownloads] = useState<DownloadItem[]>([])
  const [library, setLibrary] = useState<LibraryItem[]>([])
  const [isDownloading, setIsDownloading] = useState(false)
  const [nextId, setNextId] = useState(1)
  const [quality, setQuality] = useState('best')
  const [threads, setThreads] = useState(1)
  const [activeTab, setActiveTab] = useState<'download' | 'library'>('download')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const txtInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    EventsOn('download-progress', (data: any) => {
      setDownloads(prev => prev.map(item =>
        item.url === data.url
          ? { ...item, progress: data.progress, status: 'downloading' }
          : item
      ))
    })

    EventsOn('download-started', (data: any) => {
      setDownloads(prev => prev.map(item =>
        item.url === data.url
          ? { ...item, status: 'downloading' }
          : item
      ))
    })

    EventsOn('download-completed', (data: any) => {
      setDownloads(prev => prev.map(item =>
        item.url === data.url
          ? {
              ...item,
              progress: data.success ? 100 : item.progress,
              status: data.success ? 'completed' : 'error',
              error: data.error
            }
          : item
      ))
      if (data.success) {
        toast.success(`Hoàn thành: ${truncateUrl(data.url)}`)
      } else {
        toast.error(`Lỗi: ${truncateUrl(data.url)}`)
      }
    })

    EventsOn('download-stopped', () => {
      toast.warning('Đã dừng tải')
    })

    EventsOn('all-downloads-stopped', (data: any) => {
      setDownloads(prev => prev.map(item =>
        item.status === 'downloading'
          ? { ...item, status: 'stopped', progress: 0 }
          : item
      ))
      toast.info(`Đã dừng ${data.count} tiến trình`)
    })
  }, [])

  const getDomain = (url: string) => {
    try {
      const domain = new URL(url).hostname
      if (domain.includes('youtube') || domain.includes('youtu.be')) return 'YouTube'
      if (domain.includes('tiktok')) return 'TikTok'
      if (domain.includes('facebook') || domain.includes('fb')) return 'Facebook'
      if (domain.includes('instagram')) return 'Instagram'
      if (domain.includes('twitter') || domain.includes('x.com')) return 'X/Twitter'
      if (domain.includes('vimeo')) return 'Vimeo'
      return domain
    } catch {
      return 'Unknown'
    }
  }

  const getPlatformColor = (platform: string) => {
    switch (platform) {
      case 'YouTube': return 'bg-red-500'
      case 'TikTok': return 'bg-pink-500'
      case 'Facebook': return 'bg-blue-600'
      case 'Instagram': return 'bg-gradient-to-r from-purple-500 to-pink-500'
      case 'X/Twitter': return 'bg-gray-800'
      case 'Vimeo': return 'bg-cyan-500'
      default: return 'bg-slate-500'
    }
  }

  const truncateUrl = (url: string) => {
    if (url.length > 60) {
      return url.substring(0, 60) + '...'
    }
    return url
  }

  const handleSelectDirectory = async () => {
    const dir = await SelectDirectory()
    if (dir) {
      setOutputDir(dir)
      toast.success('Đã chọn thư mục')
    }
  }

  const handleAddUrls = (text: string) => {
    const lines = text.split('\n').filter(line => {
      const trimmed = line.trim()
      return trimmed && (trimmed.startsWith('http://') || trimmed.startsWith('https://'))
    })

    const newItems = lines.map((line, idx) => ({
      id: nextId + idx,
      url: line.trim(),
      progress: 0,
      status: 'pending' as const,
      platform: getDomain(line.trim())
    }))

    setNextId(prev => prev + lines.length)
    setDownloads(prev => [...prev, ...newItems])
    toast.success(`Đã thêm ${lines.length} link`)
  }

  const handleImportFile = () => fileInputRef.current?.click()
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => handleAddUrls(ev.target?.result as string)
    reader.readAsText(file)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleImportTxt = () => txtInputRef.current?.click()
  const handleTxtChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => handleAddUrls(ev.target?.result as string)
    reader.readAsText(file)
    if (txtInputRef.current) txtInputRef.current.value = ''
  }

  const handleClearCompleted = () => {
    setDownloads(prev => prev.filter(item => item.status !== 'completed'))
    toast.info('Đã xóa các video đã hoàn thành')
  }

  const handleClearAll = () => {
    setDownloads([])
    toast.info('Đã xóa tất cả')
  }

  const handleRemoveItem = (id: number) => {
    setDownloads(prev => prev.filter(item => item.id !== id))
  }

  const handleMoveUp = (index: number) => {
    if (index === 0) return
    setDownloads(prev => {
      const newList = [...prev]
      ;[newList[index - 1], newList[index]] = [newList[index], newList[index - 1]]
      return newList
    })
  }

  const handleMoveDown = (index: number) => {
    setDownloads(prev => {
      if (index === prev.length - 1) return prev
      const newList = [...prev]
      ;[newList[index], newList[index + 1]] = [newList[index + 1], newList[index]]
      return newList
    })
  }

  const handleStopAll = () => {
    setIsDownloading(false)
    setDownloads(prev => prev.map(item =>
      item.status === 'downloading'
        ? { ...item, status: 'stopped', progress: 0 }
        : item
    ))
    toast.warning('Đã dừng tất cả')
  }

  const handleStartDownload = async () => {
    if (!outputDir) {
      toast.error('Vui lòng chọn thư mục lưu file')
      return
    }
    if (downloads.length === 0) {
      toast.error('Vui lòng thêm ít nhất một link video')
      return
    }

    const pendingUrls = downloads
      .filter(item => item.status === 'pending' || item.status === 'stopped')
      .map(item => item.url)

    if (pendingUrls.length === 0) {
      toast.error('Không có video nào đang chờ')
      return
    }

    setIsDownloading(true)
    setDownloads(prev => prev.map(item =>
      item.status === 'pending' || item.status === 'stopped'
        ? { ...item, progress: 0, status: 'downloading' }
        : item
    ))
    toast.info(`Bắt đầu tải ${pendingUrls.length} video`)

    try {
      console.log('Calling backend with:', pendingUrls, outputDir, quality, threads)
      const result = await StartBatchDownload(pendingUrls, outputDir, quality, threads)
      console.log('Download result:', result)
    } catch (err) {
      console.error('Download error:', err)
      toast.error('Lỗi kết nối: ' + String(err))
      setIsDownloading(false)
      setDownloads(prev => prev.map(item =>
        item.status === 'downloading'
          ? { ...item, status: 'error', error: String(err) }
          : item
      ))
    }
  }


  const completedCount = downloads.filter(d => d.status === 'completed').length
  const downloadingCount = downloads.filter(d => d.status === 'downloading').length
  const errorCount = downloads.filter(d => d.status === 'error').length
  const pendingCount = downloads.filter(d => d.status === 'pending').length

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 text-white">
      <Toaster
        position="bottom-right"
        toastOptions={{
          style: {
            background: '#1e293b',
            color: '#fff',
            border: '1px solid #334155'
          }
        }}
      />

      <input type="file" ref={fileInputRef} onChange={handleFileChange} accept=".txt,.url,.m3u,.m3u8" className="hidden" />
      <input type="file" ref={txtInputRef} onChange={handleTxtChange} accept=".txt" className="hidden" />

      <div className="max-w-6xl mx-auto p-6 space-y-6">
        {/* Header */}
        <div className="text-center py-4">
          <h1 className="text-4xl font-bold bg-gradient-to-r from-cyan-400 via-blue-500 to-purple-500 bg-clip-text text-transparent">
            Batch Video Downloader
          </h1>
          <p className="text-slate-400 mt-2">Hỗ trợ YouTube, TikTok, Facebook, Instagram và nhiều hơn</p>
        </div>

        {/* Tabs */}
        <div className="flex gap-2 bg-slate-800/50 p-1 rounded-xl w-fit mx-auto">
          <button
            onClick={() => setActiveTab('download')}
            className={`px-6 py-2 rounded-lg font-medium transition-all duration-200 ${
              activeTab === 'download'
                ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-lg'
                : 'text-slate-400 hover:text-white hover:bg-slate-700'
            }`}
          >
            <span className="flex items-center gap-2">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
              Tải Video
            </span>
          </button>
          <button
            onClick={() => setActiveTab('library')}
            className={`px-6 py-2 rounded-lg font-medium transition-all duration-200 ${
              activeTab === 'library'
                ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-lg'
                : 'text-slate-400 hover:text-white hover:bg-slate-700'
            }`}
          >
            <span className="flex items-center gap-2">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
              Thư Viện ({library.length})
            </span>
          </button>
        </div>

        {activeTab === 'download' ? (
          <>
            {/* Settings Bar */}
            <div className="bg-slate-800/80 backdrop-blur rounded-2xl p-4 shadow-xl border border-slate-700">
              <div className="flex items-center gap-4 flex-wrap">
                {/* Directory */}
                <div className="flex-1 min-w-[250px]">
                  <label className="text-xs text-slate-400 mb-1 block">Thư mục lưu</label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={outputDir}
                      placeholder="Chọn thư mục..."
                      className="flex-1 bg-slate-700/50 border border-slate-600 rounded-lg px-3 py-2 text-sm
                                 focus:outline-none focus:ring-2 focus:ring-cyan-500 placeholder-slate-500"
                      readOnly
                    />
                    <button
                      onClick={handleSelectDirectory}
                      disabled={isDownloading}
                      className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 active:scale-95
                                 disabled:bg-slate-600 disabled:cursor-not-allowed
                                 rounded-lg transition-all duration-150 hover:shadow-lg hover:shadow-cyan-500/20"
                    >
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 7v10a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-6l-2-2H5a2 2 0 00-2 2z" />
                      </svg>
                    </button>
                  </div>
                </div>

                {/* Quality */}
                <div className="w-32">
                  <label className="text-xs text-slate-400 mb-1 block">Chất lượng</label>
                  <select
                    value={quality}
                    onChange={(e) => setQuality(e.target.value)}
                    disabled={isDownloading}
                    className="w-full bg-slate-700/50 border border-slate-600 rounded-lg px-3 py-2 text-sm
                               focus:outline-none focus:ring-2 focus:ring-cyan-500 disabled:opacity-50 cursor-pointer"
                  >
                    <option value="best">Tốt nhất</option>
                    <option value="1080p">1080p</option>
                    <option value="720p">720p</option>
                    <option value="480p">480p</option>
                    <option value="audio">Audio (MP3)</option>
                  </select>
                </div>

                {/* Threads */}
                <div className="w-32">
                  <label className="text-xs text-slate-400 mb-1 block">Luồng tải</label>
                  <select
                    value={threads}
                    onChange={(e) => setThreads(Number(e.target.value))}
                    disabled={isDownloading}
                    className="w-full bg-slate-700/50 border border-slate-600 rounded-lg px-3 py-2 text-sm
                               focus:outline-none focus:ring-2 focus:ring-cyan-500 disabled:opacity-50 cursor-pointer"
                  >
                    <option value={1}>1 luồng</option>
                    <option value={2}>2 luồng</option>
                    <option value={3}>3 luồng</option>
                    <option value={5}>5 luồng</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Import Buttons */}
            <div className="flex gap-3 flex-wrap">
              <button
                onClick={handleImportFile}
                disabled={isDownloading}
                className="px-4 py-2.5 bg-emerald-600/80 hover:bg-emerald-500 active:scale-95
                           disabled:bg-slate-600 disabled:cursor-not-allowed
                           rounded-xl font-medium transition-all duration-150 flex items-center gap-2
                           hover:shadow-lg hover:shadow-emerald-500/20"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 13h6m-3-3v6m5 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Import File
              </button>
              <button
                onClick={handleImportTxt}
                disabled={isDownloading}
                className="px-4 py-2.5 bg-amber-600/80 hover:bg-amber-500 active:scale-95
                           disabled:bg-slate-600 disabled:cursor-not-allowed
                           rounded-xl font-medium transition-all duration-150 flex items-center gap-2
                           hover:shadow-lg hover:shadow-amber-500/20"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
                Import TXT
              </button>
              <button
                onClick={handleClearCompleted}
                disabled={isDownloading || completedCount === 0}
                className="px-4 py-2.5 bg-slate-600/80 hover:bg-slate-500 active:scale-95
                           disabled:bg-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed
                           rounded-xl font-medium transition-all duration-150 flex items-center gap-2"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Clear Done ({completedCount})
              </button>
              <button
                onClick={handleClearAll}
                disabled={isDownloading || downloads.length === 0}
                className="px-4 py-2.5 bg-red-600/80 hover:bg-red-500 active:scale-95
                           disabled:bg-slate-700 disabled:text-slate-500 disabled:cursor-not-allowed
                           rounded-xl font-medium transition-all duration-150 flex items-center gap-2"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                </svg>
                Clear All
              </button>
            </div>

            {/* Quick Add */}
            <div className="bg-slate-800/80 backdrop-blur rounded-2xl p-5 shadow-xl border border-slate-700">
              <label className="text-sm text-slate-300 mb-2 block flex items-center gap-2">
                <svg className="w-4 h-4 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Thêm link nhanh (mỗi dòng một link)
              </label>
              <textarea
                id="quick-add"
                placeholder="https://www.youtube.com/watch?v=...&#10;https://www.tiktok.com/@user/video/...&#10;https://www.facebook.com/..."
                disabled={isDownloading}
                className="w-full h-28 bg-slate-700/50 border border-slate-600 rounded-xl px-4 py-3 text-sm
                           focus:outline-none focus:ring-2 focus:ring-cyan-500 focus:border-transparent
                           placeholder-slate-500 resize-none disabled:opacity-50 transition-all duration-200"
              />
              <div className="flex justify-between items-center mt-3">
                <span className="text-xs text-slate-500">Hỗ trợ: YouTube, TikTok, Facebook, Instagram, X, Vimeo</span>
                <button
                  onClick={() => {
                    const textarea = document.getElementById('quick-add') as HTMLTextAreaElement
                    if (textarea?.value) {
                      handleAddUrls(textarea.value)
                      textarea.value = ''
                    }
                  }}
                  disabled={isDownloading}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-500 active:scale-95
                             disabled:bg-slate-600 disabled:cursor-not-allowed
                             rounded-lg font-medium transition-all duration-150 hover:shadow-lg hover:shadow-blue-500/20"
                >
                  + Thêm vào danh sách
                </button>
              </div>
            </div>

            {/* Video List */}
            <div className="bg-slate-800/80 backdrop-blur rounded-2xl shadow-xl border border-slate-700 overflow-hidden">
              {/* Header */}
              <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between bg-slate-800/50">
                <h2 className="text-lg font-semibold flex items-center gap-2">
                  <svg className="w-5 h-5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 10h16M4 14h16M4 18h16" />
                  </svg>
                  Danh sách Video ({downloads.length})
                </h2>
                <div className="flex gap-4 text-sm">
                  {pendingCount > 0 && (
                    <span className="flex items-center gap-1 text-slate-400">
                      <span className="w-2 h-2 rounded-full bg-slate-500"></span>
                      Chờ: {pendingCount}
                    </span>
                  )}
                  {downloadingCount > 0 && (
                    <span className="flex items-center gap-1 text-blue-400">
                      <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                      </svg>
                      Đang tải: {downloadingCount}
                    </span>
                  )}
                  {completedCount > 0 && (
                    <span className="flex items-center gap-1 text-green-400">
                      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                      </svg>
                      {completedCount}
                    </span>
                  )}
                  {errorCount > 0 && (
                    <span className="flex items-center gap-1 text-red-400">
                      <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                        <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                      </svg>
                      Lỗi: {errorCount}
                    </span>
                  )}
                </div>
              </div>

              {/* List */}
              <div className="max-h-[400px] overflow-y-auto">
                {downloads.length === 0 ? (
                  <div className="py-16 text-center text-slate-500">
                    <svg className="w-16 h-16 mx-auto mb-4 opacity-50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
                    </svg>
                    <p className="text-lg">Chưa có video nào</p>
                    <p className="text-sm mt-1">Thêm link hoặc import file để bắt đầu</p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-700/50">
                    {downloads.map((item, index) => (
                      <div
                        key={item.id}
                        className={`px-6 py-3 flex items-center gap-4 hover:bg-slate-700/30 transition-all duration-200 ${
                          item.status === 'downloading' ? 'bg-blue-500/5 animate-pulse' :
                          item.status === 'completed' ? 'bg-green-500/5' :
                          item.status === 'error' ? 'bg-red-500/5' : ''
                        }`}
                      >
                        {/* Order */}
                        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center text-sm font-bold text-white flex-shrink-0 shadow-lg">
                          {index + 1}
                        </div>

                        {/* Platform */}
                        <div className={`w-3 h-3 rounded-full ${getPlatformColor(item.platform)} flex-shrink-0 shadow-md`} />

                        {/* URL */}
                        <div className="flex-1 min-w-0">
                          <p className="text-sm truncate font-medium" title={item.url}>
                            {item.url}
                          </p>
                          <div className="flex items-center gap-2 mt-0.5">
                            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-700 text-slate-400">{item.platform}</span>
                            {item.status === 'pending' && <span className="text-xs text-slate-500">Chờ xử lý</span>}
                            {item.status === 'downloading' && <span className="text-xs text-blue-400 font-medium">{item.progress}%</span>}
                            {item.status === 'completed' && <span className="text-xs text-green-400">Hoàn thành</span>}
                            {item.status === 'error' && <span className="text-xs text-red-400">Lỗi</span>}
                            {item.status === 'stopped' && <span className="text-xs text-yellow-400">Đã dừng</span>}
                          </div>
                        </div>

                        {/* Progress */}
                        <div className="w-36 flex-shrink-0">
                          <div className="h-2 bg-slate-700 rounded-full overflow-hidden shadow-inner">
                            <div
                              className={`h-full transition-all duration-300 ease-out rounded-full ${
                                item.status === 'completed' ? 'bg-gradient-to-r from-green-400 to-emerald-500' :
                                item.status === 'error' ? 'bg-red-500' :
                                item.status === 'downloading' ? 'bg-gradient-to-r from-cyan-500 via-blue-500 to-purple-500 animate-pulse' :
                                item.status === 'stopped' ? 'bg-yellow-500' :
                                'bg-slate-600'
                              }`}
                              style={{ width: `${item.progress}%` }}
                            />
                          </div>
                        </div>

                        {/* Actions */}
                        <div className="flex items-center gap-1 flex-shrink-0">
                          <button onClick={() => handleMoveUp(index)} disabled={index === 0 || isDownloading}
                            className="p-1.5 hover:bg-slate-600 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-all duration-150 active:scale-90"
                            title="Lên">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 15l7-7 7 7" />
                            </svg>
                          </button>
                          <button onClick={() => handleMoveDown(index)} disabled={index === downloads.length - 1 || isDownloading}
                            className="p-1.5 hover:bg-slate-600 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-all duration-150 active:scale-90"
                            title="Xuống">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                            </svg>
                          </button>
                          <button onClick={() => handleRemoveItem(item.id)} disabled={isDownloading}
                            className="p-1.5 hover:bg-red-500/30 rounded-lg disabled:opacity-30 disabled:cursor-not-allowed transition-all duration-150 active:scale-90"
                            title="Xóa">
                            <svg className="w-4 h-4 text-red-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex gap-4">
              {isDownloading ? (
                <button
                  onClick={handleStopAll}
                  className="flex-1 py-4 rounded-2xl font-bold text-lg transition-all duration-200
                           bg-gradient-to-r from-red-500 to-red-600 hover:brightness-110 active:scale-[0.98]
                           shadow-lg hover:shadow-red-500/30 flex items-center justify-center gap-2"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 10a1 1 0 011-1h4a1 1 0 011 1v4a1 1 0 01-1 1h-4a1 1 0 01-1-1v-4z" />
                  </svg>
                  Dừng Tất Cả
                </button>
              ) : (
                <button
                  onClick={handleStartDownload}
                  disabled={downloads.length === 0 || !outputDir || pendingCount === 0}
                  className={`flex-1 py-4 rounded-2xl font-bold text-lg transition-all duration-200 shadow-lg ${
                    downloads.length === 0 || !outputDir || pendingCount === 0
                      ? 'bg-slate-700 text-slate-500 cursor-not-allowed'
                      : 'bg-gradient-to-r from-cyan-500 via-blue-600 to-purple-600 hover:brightness-110 active:scale-[0.98] hover:shadow-xl hover:shadow-purple-500/20'
                  }`}
                >
                  <span className="flex items-center justify-center gap-2">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                    </svg>
                    Bắt đầu tải ({pendingCount} video)
                  </span>
                </button>
              )}
            </div>
          </>
        ) : (
          /* Library Tab */
          <div className="bg-slate-800/80 backdrop-blur rounded-2xl shadow-xl border border-slate-700 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-700 flex items-center justify-between bg-slate-800/50">
              <h2 className="text-lg font-semibold flex items-center gap-2">
                <svg className="w-5 h-5 text-cyan-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
                </svg>
                Thư Viện Video
              </h2>
              <button
                onClick={() => outputDir && window.open(`file://${outputDir}`)}
                disabled={!outputDir}
                className="px-4 py-2 bg-slate-700 hover:bg-slate-600 active:scale-95
                           disabled:bg-slate-800 disabled:text-slate-500
                           rounded-lg font-medium transition-all duration-150 flex items-center gap-2"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                </svg>
                Mở thư mục
              </button>
            </div>

            <div className="p-6 text-center text-slate-500">
              <svg className="w-20 h-20 mx-auto mb-4 opacity-30" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
              <p className="text-xl font-medium">Thư viện trống</p>
              <p className="text-sm mt-2">Video đã tải sẽ xuất hiện ở đây</p>
              {outputDir && (
                <p className="text-xs mt-4 text-slate-600">Thư mục: {outputDir}</p>
              )}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="text-center text-slate-500 text-sm py-4">
          Batch Video Downloader • Powered by yt-dlp
        </div>
      </div>
    </div>
  )
}

export default App

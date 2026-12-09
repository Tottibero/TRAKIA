const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
const YOUTUBE_HOSTS = new Set(['youtube.com', 'm.youtube.com', 'youtube-nocookie.com', 'youtu.be'])

export function getYoutubeVideoId(value) {
  let url
  try {
    url = new URL(value)
  } catch {
    return undefined
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  if (url.protocol !== 'https:' || !YOUTUBE_HOSTS.has(host)) return undefined
  let id
  if (host === 'youtu.be') {
    id = url.pathname.split('/').filter(Boolean)[0]
  } else if (url.pathname === '/watch') {
    id = url.searchParams.get('v') ?? undefined
  } else {
    id = url.pathname.match(/^\/(?:shorts|embed|live)\/([^/]+)$/)?.[1]
  }
  return id && VIDEO_ID.test(id) ? id : undefined
}

export function getYoutubePlaybackUrls(value, shouldPlay = false) {
  const videoId = getYoutubeVideoId(value)
  if (!videoId) return { videoId: undefined, embedUrl: undefined, externalUrl: undefined }
  return {
    videoId,
    embedUrl: shouldPlay ? `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0` : undefined,
    externalUrl: `https://www.youtube.com/watch?v=${videoId}`,
  }
}

export function safeHttpsUrl(value) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined
  } catch {
    return undefined
  }
}

export function resolveExerciseMedia(enrichment, externalReferences = []) {
  const content = enrichment?.status === 'available' ? enrichment.content : undefined
  const images = [content?.mainImage, ...(content?.additionalImages ?? [])].filter(Boolean)
  const image = images.find((candidate) => safeHttpsUrl(candidate.url))
  if (image) return { kind: 'wger', src: safeHttpsUrl(image.url), attribution: image.attribution }

  const video = externalReferences.find((reference) => reference?.provider === 'youtube')
  const videoId = video && getYoutubeVideoId(video.videoUrl)
  if (videoId) return { kind: 'youtube', src: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`, videoId }

  return undefined
}

export function getExerciseCategoryIcon(category) {
  return ['strength', 'cardio', 'functional', 'mobility', 'other'].includes(category) ? category : 'other'
}

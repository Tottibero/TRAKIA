import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import {
  getExerciseCategoryIcon,
  getYoutubePlaybackUrls,
  getYoutubeVideoId,
  resolveExerciseMedia,
  safeHttpsUrl,
} from '../src/features/workout-execution/exercise-media.js'
import { exerciseEnrichmentQueryKeys } from '../src/features/workout-execution/exercise-enrichment-queries.js'

const attribution = {
  author: 'Equipo editorial',
  license: 'CC BY-SA 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
}

test('prefiere una imagen wger autorizada y completa antes que la miniatura de vídeo', () => {
  const media = resolveExerciseMedia(
    {
      status: 'available',
      content: {
        mainImage: { url: 'https://wger.example/media/exercise-images/press.jpg', attribution },
        additionalImages: [],
      },
    },
    [{ provider: 'youtube', videoUrl: 'https://youtu.be/abcdefghijk' }],
  )
  assert.deepEqual(media, {
    kind: 'wger',
    src: 'https://wger.example/media/exercise-images/press.jpg',
    attribution,
  })
})

test('usa la miniatura de YouTube como recurso de vídeo y no acepta ID inválidos', () => {
  const refs = [{ provider: 'youtube', videoUrl: 'https://www.youtube.com/watch?v=abcdefghijk' }]
  assert.deepEqual(resolveExerciseMedia(undefined, refs), {
    kind: 'youtube',
    src: 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
    videoId: 'abcdefghijk',
  })
  assert.equal(getYoutubeVideoId('https://www.youtube.com/watch?v=bad'), undefined)
  assert.equal(getYoutubeVideoId('https://youtube.com.evil.example/watch?v=abcdefghijk'), undefined)
  assert.equal(getYoutubeVideoId('http://youtube.com/watch?v=abcdefghijk'), undefined)
})

test('solo crea una URL de iframe youtube-nocookie después de pedir reproducir', () => {
  const url = 'https://www.youtube.com/watch?v=abcdefghijk'
  assert.deepEqual(getYoutubePlaybackUrls(url, false), {
    videoId: 'abcdefghijk',
    embedUrl: undefined,
    externalUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
  })
  assert.deepEqual(getYoutubePlaybackUrls(url, true), {
    videoId: 'abcdefghijk',
    embedUrl: 'https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1&rel=0',
    externalUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
  })
  assert.deepEqual(getYoutubePlaybackUrls('https://youtube.com/watch?v=bad', true), {
    videoId: undefined,
    embedUrl: undefined,
    externalUrl: undefined,
  })
})

test('componentes mantienen el iframe bajo demanda y lo desmontan al cerrar detalle', async () => {
  const player = await readFile(
    new URL('../src/features/workout-execution/components/YoutubeVideoPlayer.vue', import.meta.url),
    'utf8',
  )
  const detail = await readFile(
    new URL('../src/features/workout-execution/components/ExerciseMediaDetail.vue', import.meta.url),
    'utf8',
  )
  assert.match(player, /<div v-if="embedUrl" class="youtube-video__frame">/)
  assert.match(player, /v-if="videoId && !playing"/)
  assert.match(player, /function stopPlayback\(\) \{\s*playing\.value = false/s)
  assert.match(detail, /<section\s+v-if="isOpen"\s+class="exercise-media-detail"/)
  assert.match(detail, /function closeDetail\(\) \{\s*isOpen\.value = false\s*emit\('close'\)/s)
})

test('el botón de información no comparte la acción de selección de la tarjeta', async () => {
  const card = await readFile(
    new URL('../src/features/workout-execution/components/ExerciseMediaCard.vue', import.meta.url),
    'utf8',
  )
  const panel = await readFile(
    new URL(
      '../src/features/workout-execution/components/WorkoutExerciseSelectionPanel.vue',
      import.meta.url,
    ),
    'utf8',
  )
  const detail = await readFile(
    new URL('../src/features/workout-execution/components/ExerciseMediaDetail.vue', import.meta.url),
    'utf8',
  )
  const select = card.indexOf('class="exercise-media-card__select"')
  const info = card.indexOf('class="exercise-media-card__info"')
  assert.ok(select >= 0 && info > select)
  assert.match(card.slice(select, info), /@click="emit\('select', exerciseKey\)"/)
  assert.match(card.slice(info), /@click\.stop="openInfo"/)
  assert.match(card, /emit\('info', \{ exerciseKey: props\.exerciseKey, trigger \}\)/)
  assert.match(card.slice(info), /width: 44px;/)
  assert.match(card.slice(info), /height: 44px;/)

  const openInfo = panel.match(/async function openInfo\([\s\S]*?\n}/)?.[0]
  const closeInfo = panel.match(/async function closeInfo\([\s\S]*?\n}/)?.[0]
  assert.ok(openInfo)
  assert.ok(closeInfo)
  assert.match(openInfo, /infoTrigger\.value = input\.trigger/)
  assert.match(openInfo, /infoExerciseKey\.value = input\.exerciseKey[\s\S]*await nextTick\(\)/)
  assert.match(openInfo, /detail\.value\?\.scrollToHeader\(scrollBehavior\(\)\)/)
  assert.doesNotMatch(openInfo, /localSelections|confirm\(|timer|start\(/i)
  assert.match(
    panel,
    /window\.matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches \? 'auto' : 'smooth'/,
  )
  assert.match(closeInfo, /infoExerciseKey\.value = null[\s\S]*await nextTick\(\)/)
  assert.match(closeInfo, /trigger\.focus\(\{ preventScroll: true \}\)[\s\S]*trigger\.scrollIntoView/)
  assert.doesNotMatch(closeInfo, /localSelections|confirm\(|timer|start\(/i)
  assert.match(
    detail,
    /function scrollToHeader\(behavior: 'auto' \| 'smooth'\)[\s\S]*scrollIntoView\(\{ behavior, block: 'start' \}\)/,
  )
  assert.match(detail, /ref="detailHeader"/)
})

test('el modo solo lectura conserva el acceso multimedia sin exponer la acción de selección', async () => {
  const card = await readFile(
    new URL('../src/features/workout-execution/components/ExerciseMediaCard.vue', import.meta.url),
    'utf8',
  )
  const activeMedia = await readFile(
    new URL(
      '../src/features/workout-execution/components/WorkoutExecutionExerciseMedia.vue',
      import.meta.url,
    ),
    'utf8',
  )
  assert.match(card, /v-if="!displayOnly"\s+class="exercise-media-card__select"/)
  assert.match(card, /<div v-else class="exercise-media-card__display">/)
  assert.match(activeMedia, /useExecutionExerciseEnrichment/)
  assert.match(activeMedia, /display-only[\s\S]*@info="openInfo"/)
  assert.match(activeMedia, /<ExerciseMediaDetail[\s\S]*@close="closeInfo"/)
  assert.match(activeMedia, /scrollToHeader\(scrollBehavior\(\)\)/)
  assert.match(activeMedia, /trigger\.scrollIntoView\(\{ behavior: scrollBehavior\(\), block: 'center' \}\)/)
  assert.doesNotMatch(activeMedia, /flow\.(?:start|pause|resume|transition)|emit\(['"]select/)
})

test('el panel multimedia reutilizable cubre fuerza, circuito fijo y AMRAP', async () => {
  const views = await Promise.all(
    ['OnlineStrengthExecutionView.vue', 'OnlineCircuitExecutionView.vue', 'OnlineAmrapExecutionView.vue'].map(
      (file) => readFile(new URL(`../src/features/workout-execution/views/${file}`, import.meta.url), 'utf8'),
    ),
  )
  for (const view of views) assert.match(view, /import WorkoutExerciseSelectionPanel from/)
})

test('la imagen conserva proporciones, cambia a icono de categoría ante error y no renderiza HTML externo', async () => {
  const image = await readFile(
    new URL('../src/features/workout-execution/components/ExerciseMediaImage.vue', import.meta.url),
    'utf8',
  )
  const detail = await readFile(
    new URL('../src/features/workout-execution/components/ExerciseMediaDetail.vue', import.meta.url),
    'utf8',
  )
  assert.match(image, /@error="onImageError"/)
  assert.match(image, /object-fit: contain/)
  assert.match(image, /aspect-ratio: 16 \/ 9/)
  assert.match(detail, /\{\{ content\.description \}\}/)
  assert.doesNotMatch(detail, /v-html=/)
})

test('sin referencias externas usa el icono de categoría y estados opcionales sin contenido no filtran medios', () => {
  for (const status of ['no_content', 'reference_missing', 'not_found', 'temporarily_unavailable']) {
    assert.equal(resolveExerciseMedia({ status, content: undefined }, []), undefined)
  }
  assert.equal(getExerciseCategoryIcon('strength'), 'strength')
  assert.equal(getExerciseCategoryIcon('cardio'), 'cardio')
  assert.equal(getExerciseCategoryIcon('functional'), 'functional')
  assert.equal(getExerciseCategoryIcon('mobility'), 'mobility')
  assert.equal(getExerciseCategoryIcon('other'), 'other')
  assert.equal(getExerciseCategoryIcon('unknown'), 'other')
})

test('rechaza enlaces de imagen inseguros y conserva URLs HTTPS limpias', () => {
  assert.equal(safeHttpsUrl('https://media.example/image.jpg'), 'https://media.example/image.jpg')
  assert.equal(safeHttpsUrl('javascript:alert(1)'), undefined)
  assert.equal(safeHttpsUrl('http://media.example/image.jpg'), undefined)
  assert.equal(safeHttpsUrl('https://user:pass@media.example/image.jpg'), undefined)
})

test('usa cachés independientes para catálogo y snapshot de ejecución', () => {
  assert.deepEqual(exerciseEnrichmentQueryKeys.catalog('press-de-banca'), [
    'exercise-enrichment',
    'catalog',
    'press-de-banca',
  ])
  assert.deepEqual(exerciseEnrichmentQueryKeys.execution('execution-1', 'press-de-banca'), [
    'exercise-enrichment',
    'execution',
    'execution-1',
    'press-de-banca',
  ])
  assert.notDeepEqual(
    exerciseEnrichmentQueryKeys.catalog('press-de-banca'),
    exerciseEnrichmentQueryKeys.execution('execution-1', 'press-de-banca'),
  )
})

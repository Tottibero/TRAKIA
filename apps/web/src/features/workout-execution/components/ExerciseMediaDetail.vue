<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue'
import type {
  ExerciseCategory,
  ExerciseEnrichmentResponse,
  ExerciseExternalReference,
} from '@trakia/contracts'
import { safeHttpsUrl } from '../exercise-media.js'
import ExerciseMediaImage from './ExerciseMediaImage.vue'
import YoutubeVideoPlayer from './YoutubeVideoPlayer.vue'

const props = withDefaults(
  defineProps<{
    name: string
    category: ExerciseCategory
    enrichment?: ExerciseEnrichmentResponse
    externalReferences?: ExerciseExternalReference[]
  }>(),
  { enrichment: undefined, externalReferences: () => [] },
)

const emit = defineEmits<{ close: [] }>()
const isOpen = ref(true)
const detailHeader = useTemplateRef<{
  scrollIntoView: (options: { behavior: 'auto' | 'smooth'; block: 'start' }) => void
}>('detailHeader')

const content = computed(() =>
  props.enrichment?.status === 'available' ? props.enrichment.content : undefined,
)
const images = computed(() =>
  [content.value?.mainImage, ...(content.value?.additionalImages ?? [])]
    .filter((image): image is NonNullable<typeof image> => Boolean(image))
    .filter((image) => Boolean(safeHttpsUrl(image.url))),
)
const youtubeReferences = computed(() =>
  (props.externalReferences ?? []).filter((reference) => reference.provider === 'youtube'),
)

function creditLabel(credit: { author: string; title?: string; license: string }) {
  return [credit.author, credit.title, credit.license].filter(Boolean).join(' · ')
}

function closeDetail() {
  isOpen.value = false
  emit('close')
}

function scrollToHeader(behavior: 'auto' | 'smooth') {
  detailHeader.value?.scrollIntoView({ behavior, block: 'start' })
}

defineExpose({ scrollToHeader })
</script>

<template>
  <section
    v-if="isOpen"
    class="exercise-media-detail"
    role="region"
    :aria-label="`Información multimedia de ${name}`"
  >
    <header ref="detailHeader" class="exercise-media-detail__header">
      <h2>{{ name }}</h2>
      <button class="exercise-media-detail__close" type="button" @click="closeDetail">Cerrar</button>
    </header>

    <div v-if="images.length" class="exercise-media-detail__gallery" aria-label="Imágenes del ejercicio">
      <figure
        v-for="(image, index) in images"
        :key="`${image.url}-${index}`"
        class="exercise-media-detail__figure"
      >
        <ExerciseMediaImage
          :category="category"
          :src="safeHttpsUrl(image.url)"
          :alt="`Imagen ${index + 1} de ${name}`"
        />
        <figcaption class="exercise-media-detail__credit">
          <span>{{ creditLabel(image.attribution) }}</span>
          <a
            v-if="safeHttpsUrl(image.attribution.licenseUrl)"
            :href="safeHttpsUrl(image.attribution.licenseUrl)"
            target="_blank"
            rel="noopener noreferrer"
            >Licencia</a
          >
          <a
            v-if="image.attribution.sourceUrl && safeHttpsUrl(image.attribution.sourceUrl)"
            :href="safeHttpsUrl(image.attribution.sourceUrl)"
            target="_blank"
            rel="noopener noreferrer"
            >Fuente</a
          >
          <a
            v-if="image.attribution.authorUrl && safeHttpsUrl(image.attribution.authorUrl)"
            :href="safeHttpsUrl(image.attribution.authorUrl)"
            target="_blank"
            rel="noopener noreferrer"
            >Autor</a
          >
        </figcaption>
      </figure>
    </div>

    <div v-if="content?.description" class="exercise-media-detail__description">
      <h3>Descripción técnica</h3>
      <p>{{ content.description }}</p>
      <p v-if="content.descriptionAttribution" class="exercise-media-detail__credit">
        {{ creditLabel(content.descriptionAttribution) }}
        <a
          v-if="safeHttpsUrl(content.descriptionAttribution.licenseUrl)"
          :href="safeHttpsUrl(content.descriptionAttribution.licenseUrl)"
          target="_blank"
          rel="noopener noreferrer"
          >Licencia</a
        >
        <a
          v-if="
            content.descriptionAttribution.sourceUrl && safeHttpsUrl(content.descriptionAttribution.sourceUrl)
          "
          :href="safeHttpsUrl(content.descriptionAttribution.sourceUrl)"
          target="_blank"
          rel="noopener noreferrer"
          >Fuente</a
        >
        <a
          v-if="
            content.descriptionAttribution.authorUrl && safeHttpsUrl(content.descriptionAttribution.authorUrl)
          "
          :href="safeHttpsUrl(content.descriptionAttribution.authorUrl)"
          target="_blank"
          rel="noopener noreferrer"
          >Autor</a
        >
      </p>
    </div>

    <p
      v-if="!images.length && !content?.description && !youtubeReferences.length"
      class="exercise-media-detail__empty"
    >
      Sin información multimedia disponible.
    </p>

    <div v-for="(reference, index) in youtubeReferences" :key="`${reference.videoUrl}-${index}`">
      <YoutubeVideoPlayer :video-url="reference.videoUrl" :title="name" />
    </div>
  </section>
</template>

<style scoped>
.exercise-media-detail {
  min-width: 0;
  border: 1px solid var(--trakia-border, #303434);
  border-radius: 12px;
  padding: 14px;
  background: var(--trakia-surface, #141616);
}
.exercise-media-detail__header {
  display: flex;
  align-items: flex-start;
  gap: 12px;
}
.exercise-media-detail__header h2 {
  min-width: 0;
  margin: 0;
  font-size: 18px;
  line-height: 1.25;
  font-weight: 600;
  overflow-wrap: break-word;
}
.exercise-media-detail__close {
  flex: 0 0 auto;
  min-height: 44px;
  margin-left: auto;
  border: 1px solid var(--trakia-border, #303434);
  border-radius: 8px;
  padding: 0 12px;
  background: transparent;
  color: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.exercise-media-detail__close:focus-visible {
  outline: 2px solid var(--trakia-focus, #fe514a);
  outline-offset: 2px;
}
.exercise-media-detail__gallery {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
  gap: 8px;
  margin-top: 12px;
}
.exercise-media-detail__figure {
  min-width: 0;
  overflow: hidden;
  margin: 0;
  border: 1px solid var(--trakia-border, #303434);
  border-radius: 8px;
}
.exercise-media-detail__credit {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  margin: 0;
  padding: 7px 8px;
  color: var(--trakia-foreground-secondary, #b2b3ae);
  font-size: 11px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.exercise-media-detail__credit a {
  color: var(--trakia-exercise, #8be9fd);
  text-underline-offset: 3px;
}
.exercise-media-detail__description {
  margin-top: 13px;
}
.exercise-media-detail__description h3 {
  margin: 0 0 5px;
  font-size: 13px;
  font-weight: 600;
}
.exercise-media-detail__description p {
  margin: 0;
  color: #d8d6d0;
  font-size: 13px;
  line-height: 1.5;
  white-space: pre-line;
}
.exercise-media-detail__description .exercise-media-detail__credit {
  margin-top: 6px;
  padding: 0;
  color: var(--trakia-foreground-secondary, #b2b3ae);
}
.exercise-media-detail__empty {
  margin: 12px 0 0;
  color: var(--trakia-foreground-secondary, #b2b3ae);
  font-size: 13px;
}
@media (max-width: 700px) {
  .exercise-media-detail {
    padding: 12px;
  }
}
</style>

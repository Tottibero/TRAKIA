<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { ExerciseCategory } from '@trakia/contracts'
import { getExerciseCategoryIcon } from '../exercise-media.js'

const props = withDefaults(
  defineProps<{
    category: ExerciseCategory
    src?: string
    kind?: 'wger' | 'youtube'
    videoId?: string
    alt?: string
    loading?: boolean
    compact?: boolean
  }>(),
  { src: undefined, kind: 'wger', videoId: undefined, alt: '', loading: false, compact: false },
)

const failed = ref(false)
watch(
  () => props.src,
  () => (failed.value = false),
)
const icon = computed(() => getExerciseCategoryIcon(props.category))
const showImage = computed(() => Boolean(props.src) && !failed.value && !props.loading)

function onImageError() {
  failed.value = true
}
</script>

<template>
  <div
    class="exercise-media-image"
    :class="[
      `is-${icon}`,
      {
        'is-loading': loading,
        'is-compact': compact,
        'is-video': kind === 'youtube',
        'is-wger-image': kind === 'wger' && showImage,
      },
    ]"
    aria-hidden="true"
  >
    <span v-if="loading" class="exercise-media-image__skeleton"></span>
    <img
      v-else-if="showImage"
      :src="src"
      :alt="alt"
      loading="lazy"
      decoding="async"
      referrerpolicy="no-referrer"
      @error="onImageError"
    />
    <svg
      v-else
      class="exercise-media-image__fallback"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
    >
      <template v-if="icon === 'strength'">
        <path d="M3 8v8m3-11v14m12-14v14m3-11v8M6 12h12" />
      </template>
      <template v-else-if="icon === 'cardio'">
        <path d="M3 12h4l2-6 4 12 2-6h6" />
      </template>
      <template v-else-if="icon === 'functional'">
        <circle cx="12" cy="5" r="2" />
        <path d="m9 21 2-6-4 2-2-4m8 8-1-6 4 2 3-4M7 10l4 2 5-2" />
      </template>
      <template v-else-if="icon === 'mobility'">
        <circle cx="12" cy="12" r="8" />
        <path d="M8 12a4 4 0 0 1 8 0m-4-8v3m0 10v3" />
      </template>
      <template v-else>
        <circle cx="12" cy="12" r="8" />
        <path d="M8 12h8M12 8v8" />
      </template>
    </svg>
    <span v-if="showImage && kind === 'youtube'" class="exercise-media-image__youtube">
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3.9v8.2L12 8z" /></svg>
      <span>YouTube</span>
    </span>
  </div>
</template>

<style scoped>
.exercise-media-image {
  position: relative;
  display: grid;
  width: 100%;
  aspect-ratio: 16 / 9;
  place-items: center;
  overflow: hidden;
  border-bottom: 1px solid var(--trakia-border, #303434);
  background: #202423;
  color: var(--trakia-foreground-secondary, #b2b3ae);
}
.exercise-media-image img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.is-wger-image {
  background: #f4f4f4;
}
.exercise-media-image__fallback {
  width: 30px;
  height: 30px;
  color: var(--trakia-text-strong, #d8d6d0);
}
.is-compact .exercise-media-image__fallback {
  width: 24px;
  height: 24px;
}
.is-video {
  background: var(--trakia-surface-raised, #1c1f1f);
}
.exercise-media-image__youtube {
  position: absolute;
  right: 6px;
  bottom: 6px;
  display: flex;
  min-height: 22px;
  align-items: center;
  gap: 3px;
  border: 1px solid var(--trakia-border, #303434);
  border-radius: var(--trakia-radius-control, 8px);
  padding: 2px 5px;
  background: var(--trakia-background, #0b0c0c);
  color: var(--trakia-text, #f4f1eb);
}
.exercise-media-image__youtube svg {
  width: 13px;
  height: 13px;
  fill: currentColor;
}
.exercise-media-image__youtube span {
  font-size: 9px;
  line-height: 1;
  font-weight: 600;
}
.exercise-media-image__skeleton {
  position: absolute;
  inset: 0;
  background: linear-gradient(100deg, #1c201f 20%, #303634 38%, #1c201f 56%);
  background-size: 200% 100%;
  animation: media-shimmer 1.4s linear infinite;
}
.is-loading .exercise-media-image__fallback {
  opacity: 0.25;
}
@keyframes media-shimmer {
  to {
    background-position: -200% 0;
  }
}
@media (prefers-reduced-motion: reduce) {
  .exercise-media-image__skeleton {
    animation: none;
  }
}
</style>

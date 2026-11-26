<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { getYoutubePlaybackUrls } from '../exercise-media.js'

const props = defineProps<{ videoUrl: string; title: string }>()
const playing = ref(false)
const playbackUrls = computed(() => getYoutubePlaybackUrls(props.videoUrl, playing.value))
const videoId = computed(() => playbackUrls.value.videoId)
const embedUrl = computed(() => playbackUrls.value.embedUrl)
const externalUrl = computed(() => playbackUrls.value.externalUrl)

watch(videoId, () => (playing.value = false))

function stopPlayback() {
  playing.value = false
}
</script>

<template>
  <div class="youtube-video">
    <div class="youtube-video__actions">
      <button v-if="videoId && !playing" class="youtube-video__play" type="button" @click="playing = true">
        Reproducir vídeo
      </button>
      <a
        v-if="externalUrl"
        class="youtube-video__external"
        :href="externalUrl"
        target="_blank"
        rel="noopener noreferrer"
      >
        Abrir en YouTube
      </a>
      <span v-if="!videoId" class="youtube-video__invalid">Vídeo no disponible</span>
      <button v-if="playing" class="youtube-video__stop" type="button" @click="stopPlayback">
        Detener vídeo
      </button>
    </div>
    <div v-if="embedUrl" class="youtube-video__frame">
      <iframe
        :src="embedUrl"
        :title="`Vídeo de ejercicio: ${title}`"
        allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowfullscreen
        referrerpolicy="strict-origin-when-cross-origin"
      />
    </div>
  </div>
</template>

<style scoped>
.youtube-video {
  margin-top: 12px;
  border-top: 1px solid var(--trakia-border, #303434);
  padding-top: 10px;
}
.youtube-video__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
}
.youtube-video__play {
  min-height: 44px;
  border: 0;
  border-radius: 8px;
  padding: 0 13px;
  background: var(--trakia-primary-action, #c81f19);
  color: white;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
}
.youtube-video__play:hover {
  background: #ad1a15;
}
.youtube-video__external {
  color: var(--trakia-foreground-secondary, #b2b3ae);
  font-size: 12px;
  text-underline-offset: 3px;
}
.youtube-video__stop {
  min-height: 44px;
  border: 1px solid var(--trakia-border, #303434);
  border-radius: 8px;
  padding: 0 12px;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.youtube-video__invalid {
  color: var(--trakia-foreground-secondary, #b2b3ae);
  font-size: 12px;
}
.youtube-video__frame {
  width: 100%;
  aspect-ratio: 16 / 9;
  margin-top: 10px;
  overflow: hidden;
  border: 1px solid var(--trakia-border, #303434);
  border-radius: 8px;
  background: #0b0c0c;
}
.youtube-video__frame iframe {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
}
</style>

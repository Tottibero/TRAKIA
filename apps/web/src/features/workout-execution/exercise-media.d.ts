import type {
  ExerciseCategory,
  ExerciseEnrichmentResponse,
  ExerciseExternalReference,
} from '@trakia/contracts'

export type ExerciseMediaSource =
  | {
      kind: 'wger'
      src: string
      attribution: NonNullable<ExerciseEnrichmentResponse['content']>['mainImage'] extends infer Image
        ? NonNullable<Image>['attribution']
        : never
    }
  | { kind: 'youtube'; src: string; videoId: string }

export function getYoutubeVideoId(value: string): string | undefined
export function getYoutubePlaybackUrls(
  value: string,
  shouldPlay?: boolean,
): { videoId: string | undefined; embedUrl: string | undefined; externalUrl: string | undefined }
export function safeHttpsUrl(value: string): string | undefined
export function resolveExerciseMedia(
  enrichment: ExerciseEnrichmentResponse | undefined,
  externalReferences?: ExerciseExternalReference[],
): ExerciseMediaSource | undefined
export function getExerciseCategoryIcon(category: ExerciseCategory | string): ExerciseCategory

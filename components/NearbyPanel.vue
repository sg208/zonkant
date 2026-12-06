<script setup lang="ts">
import type { LatLon } from '~/types/sun';
import { NEARBY_RADIUS_KM, taxonPageUrl } from '~/utils/inaturalist';

const props = defineProps<{
  lat: number;
  lon: number;
}>();

const { t } = useI18n();
const { appLocale, intlTag } = useAppLocale();
const titleId = `${useId()}-title`;
const point = computed<LatLon>(() => ({ lat: props.lat, lon: props.lon }));
const { isShown, status, species, total, show, retry } = useNearbySpecies(
  point,
  appLocale
);
const radius = NEARBY_RADIUS_KM;
const statusElement = ref<HTMLElement | null>(null);
// The pressed button leaves the DOM; focus moves to the status so keyboard
// and screen-reader users stay in the panel instead of dropping to <body>
const moveFocusToStatus = async (): Promise<void> => {
  await nextTick();
  statusElement.value?.focus();
};
const handleShow = (): void => {
  show();
  void moveFocusToStatus();
};
const handleRetry = (): void => {
  retry();
  void moveFocusToStatus();
};
// Old rows stay while a refresh runs, so the controls below do not jump
const isListVisible = computed(
  () =>
    species.value.length > 0 &&
    (status.value === 'results' || status.value === 'loading')
);

const formatCount = (count: number): string =>
  new Intl.NumberFormat(intlTag.value).format(count);

// One polite region carries every state change, the result count included
const statusText = computed(() => {
  if (status.value === 'loading') return t('nearby.loading');
  if (status.value === 'empty') return t('nearby.empty', { radius });
  if (status.value === 'error') return t('nearby.error');
  if (status.value !== 'results') return '';
  const count = formatCount(total.value);
  return t('nearby.found', { count, radius }, total.value);
});
</script>

<template>
  <section class="nearby" :aria-labelledby="titleId">
    <h2 :id="titleId" class="nearby__title">{{ t('nearby.title') }}</h2>
    <p class="nearby__hint">{{ t('nearby.hint', { radius }) }}</p>
    <button
      v-if="!isShown"
      type="button"
      class="nearby__button"
      @click="handleShow"
    >
      {{ t('nearby.show') }}
    </button>
    <p ref="statusElement" class="nearby__status" role="status" tabindex="-1">
      {{ statusText }}
    </p>
    <button
      v-if="status === 'error'"
      type="button"
      class="nearby__button"
      @click="handleRetry"
    >
      {{ t('nearby.retry') }}
    </button>

    <ul
      v-if="isListVisible"
      class="nearby__list"
      :aria-busy="status === 'loading'"
      :aria-label="t('nearby.listLabel')"
    >
      <li v-for="item in species" :key="item.id" class="nearby__item">
        <img
          v-if="item.photo"
          class="nearby__photo"
          :src="item.photo.url"
          :alt="
            t('nearby.photoAlt', {
              name: item.commonName ?? item.scientificName,
            })
          "
          width="64"
          height="64"
          loading="lazy"
          decoding="async"
          referrerpolicy="no-referrer"
        />
        <span v-else class="nearby__photo" aria-hidden="true" />
        <div class="nearby__text">
          <a
            class="nearby__name"
            :href="taxonPageUrl(item.id)"
            target="_blank"
            rel="noopener noreferrer"
          >
            {{ item.commonName ?? item.scientificName }}
            <span class="visually-hidden">{{ t('common.opensInNewTab') }}</span>
          </a>
          <span v-if="item.commonName" class="nearby__latin" lang="la">{{
            item.scientificName
          }}</span>
          <span class="nearby__count">{{
            t(
              'nearby.sightings',
              { count: formatCount(item.count) },
              item.count
            )
          }}</span>
          <span v-if="item.photo" class="nearby__credit"
            >{{ t('nearby.photo') }} {{ item.photo.credit }}</span
          >
        </div>
      </li>
    </ul>

    <i18n-t v-if="isShown" keypath="nearby.source" tag="p" class="nearby__fine">
      <template #inat>
        <a
          href="https://www.inaturalist.org"
          target="_blank"
          rel="noopener noreferrer"
          >iNaturalist<span class="visually-hidden">
            {{ t('common.opensInNewTab') }}</span
          ></a
        >
      </template>
    </i18n-t>
  </section>
</template>

<style scoped>
.nearby {
  display: grid;
  gap: var(--space-3);
}
.nearby__title {
  font-size: var(--text-body);
  font-weight: 700;
  color: var(--ink-soft);
}
.nearby__hint,
.nearby__fine {
  font-size: var(--text-small);
  color: var(--ink-soft);
}
.nearby__status:empty {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.nearby {
  position: relative;
}
.nearby__status:focus-visible {
  outline: 3px solid var(--focus);
  outline-offset: 2px;
}
.nearby__status {
  font-weight: 600;
}
.nearby__button {
  justify-self: start;
  min-height: var(--target);
  padding: 0 var(--space-3);
  border: 2px solid var(--ink);
  border-radius: 0;
  background: var(--ground);
  color: var(--ink);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.nearby__button:focus-visible,
.nearby a:focus-visible {
  outline: 3px solid var(--focus);
  outline-offset: 2px;
}
.nearby__list {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.nearby__item {
  display: grid;
  grid-template-columns: 4rem minmax(0, 1fr);
  gap: var(--space-3);
  align-items: start;
  border-top: 2px solid var(--surface);
  padding-top: var(--space-2);
}
.nearby__photo {
  display: block;
  width: 4rem;
  height: 4rem;
  object-fit: cover;
  background: var(--surface);
}
.nearby__text {
  display: grid;
  gap: var(--space-1);
  overflow-wrap: anywhere;
}
.nearby__name {
  display: inline-flex;
  align-items: center;
  min-height: var(--target);
  font-weight: 700;
  text-decoration-thickness: 2px;
}
.nearby__latin {
  font-style: italic;
}
.nearby__count {
  font-size: var(--text-small);
}
.nearby__credit {
  font-size: var(--text-small);
  color: var(--ink-soft);
}
</style>

import { flushPromises } from '@vue/test-utils';
import { mountSuspended } from '@nuxt/test-utils/runtime';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NearbyPanel from '~/components/NearbyPanel.vue';

const BODY = {
  total_results: 42,
  results: [
    {
      count: 17,
      taxon: {
        id: 3017,
        name: 'Columba livia',
        preferred_common_name: 'Rock Pigeon',
        default_photo: {
          square_url:
            'https://inaturalist-open-data.s3.amazonaws.com/photos/1/square.jpg',
          attribution:
            '(c) Jane Doe, some rights reserved (CC BY-NC), uploaded by jdoe',
        },
      },
    },
    { count: 1, taxon: { id: 48484, name: 'Harmonia axyridis' } },
  ],
};

const fetchMock = vi.fn();

const mountPanel = async (
  route?: string
): Promise<Awaited<ReturnType<typeof mountSuspended>>> =>
  mountSuspended(NearbyPanel, {
    props: { lat: 52.3731, lon: 4.8926 },
    ...(route ? { route } : {}),
  });

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(
    async () => new Response(JSON.stringify(BODY), { status: 200 })
  );
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('NearbyPanel', () => {
  it('moves focus to the status when the show button leaves the page', async () => {
    const wrapper = await mountPanel();
    const host = document.createElement('div');
    document.body.append(host);
    wrapper.unmount();
    const attached = await mountSuspended(NearbyPanel, {
      props: { lat: 52.3731, lon: 4.8926 },
      attachTo: host,
    });
    await attached.get('button').trigger('click');
    await flushPromises();
    expect(document.activeElement).toBe(
      attached.get('[role="status"]').element
    );
    attached.unmount();
    host.remove();
  });

  it('is a labelled section that sends nothing until the button is pressed', async () => {
    const wrapper = await mountPanel();
    const section = wrapper.get('section');
    const heading = wrapper.get('h2');
    expect(section.attributes('aria-labelledby')).toBe(
      heading.attributes('id')
    );
    expect(heading.text()).toBe('What lives here');
    expect(wrapper.text()).toContain('rounded to about 1 km');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(wrapper.get('[role="status"]').text()).toBe('');
  });

  it('lists species as a real list with photo alt, names, count and credit', async () => {
    const wrapper = await mountPanel();
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(wrapper.get('[role="status"]').text()).toBe(
      '42 species seen within 3 km, most seen first'
    );
    const list = wrapper.get('ul');
    expect(list.attributes('aria-label')).toBe('Species near this point');
    const items = list.findAll('li');
    expect(items).toHaveLength(2);
    const first = items[0]!;
    const image = first.get('img');
    expect(image.attributes('alt')).toBe('Photo of Rock Pigeon');
    expect(image.attributes('referrerpolicy')).toBe('no-referrer');
    expect(first.text()).toContain('Rock Pigeon');
    expect(first.get('[lang="la"]').text()).toBe('Columba livia');
    expect(first.text()).toContain('17 sightings');
    expect(first.text()).toContain(
      '(c) Jane Doe, some rights reserved (CC BY-NC)'
    );
    expect(first.text()).not.toContain('uploaded by');
    const link = first.get('a');
    expect(link.attributes('href')).toBe(
      'https://www.inaturalist.org/taxa/3017'
    );
    expect(link.attributes('rel')).toContain('noopener');
    const second = items[1]!;
    expect(second.find('img').exists()).toBe(false);
    expect(second.text()).toContain('Harmonia axyridis');
    expect(second.text()).toContain('1 sighting');
    expect(wrapper.text()).toContain('iNaturalist');
    expect(wrapper.find('button').exists()).toBe(false);
  });

  it('shows the empty state', async () => {
    fetchMock.mockImplementation(
      async () =>
        new Response(JSON.stringify({ total_results: 0, results: [] }), {
          status: 200,
        })
    );
    const wrapper = await mountPanel();
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.get('[role="status"]').text()).toBe(
      'No confirmed sightings within 3 km yet.'
    );
    expect(wrapper.find('ul').exists()).toBe(false);
  });

  it('shows the error with a working retry', async () => {
    fetchMock.mockImplementationOnce(
      async () => new Response('x', { status: 500 })
    );
    const wrapper = await mountPanel();
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(wrapper.get('[role="status"]').text()).toContain(
      'iNaturalist could not be reached'
    );
    const retry = wrapper.get('button');
    expect(retry.text()).toBe('Try again');
    await retry.trigger('click');
    await flushPromises();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(wrapper.findAll('li')).toHaveLength(2);
  });

  it('asks iNaturalist for Dutch names on the Dutch site', async () => {
    const wrapper = await mountPanel('/nl');
    expect(wrapper.get('h2').text()).toBe('Wat leeft hier');
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('locale=nl');
    expect(wrapper.get('[role="status"]').text()).toBe(
      '42 soorten gezien binnen 3 km, meest geziene eerst'
    );
  });
});

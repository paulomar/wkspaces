import { mount } from 'svelte';
import '../../ui/theme.css';
import { chromeApi } from '../../ui/api';
import Settings from '../../ui/Settings.svelte';

document.documentElement.lang = chrome.i18n.getUILanguage();
mount(Settings, {
  target: document.getElementById('app') as HTMLElement,
  props: { api: chromeApi },
});

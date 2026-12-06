import { mount } from 'svelte';
import '../../ui/theme.css';
import { chromeApi } from '../../ui/api';
import Launcher from '../../ui/Launcher.svelte';

document.documentElement.lang = chrome.i18n.getUILanguage();
mount(Launcher, {
  target: document.getElementById('app') as HTMLElement,
  props: { api: chromeApi, mode: 'popup', onClose: () => window.close() },
});

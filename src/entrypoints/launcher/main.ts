import { mount } from 'svelte';
import '../../ui/theme.css';
import { chromeApi } from '../../ui/api';
import LauncherTab from '../../ui/LauncherTab.svelte';

document.documentElement.lang = chrome.i18n.getUILanguage();
mount(LauncherTab, {
  target: document.getElementById('app') as HTMLElement,
  props: { api: chromeApi },
});

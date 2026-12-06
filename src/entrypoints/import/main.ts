import { mount } from 'svelte';
import '../../ui/theme.css';
import { chromeApi } from '../../ui/api';
import ImportWindows from '../../ui/ImportWindows.svelte';

document.documentElement.lang = chrome.i18n.getUILanguage();
document.title = chrome.i18n.getMessage('importTitle') || document.title;
mount(ImportWindows, {
  target: document.getElementById('app') as HTMLElement,
  props: { api: chromeApi },
});

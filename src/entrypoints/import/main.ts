import { mount } from 'svelte';
import '../../ui/theme.css';
import ImportGuide from '../../ui/ImportGuide.svelte';

document.documentElement.lang = chrome.i18n.getUILanguage();
document.title = chrome.i18n.getMessage('importGuideTitle') || document.title;
mount(ImportGuide, {
  target: document.getElementById('app') as HTMLElement,
  props: { onClose: () => window.close() },
});

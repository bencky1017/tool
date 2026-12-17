(() => {
  'use strict';

  const $ = selector => document.querySelector(selector);
  const root = document.documentElement;
  const cards = $('#cards');
  const tags = $('#tags');
  const search = $('#search');

  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }

  function save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch { return false; }
  }

  let statusTimer;
  function notify(text) {
    $('#status').textContent = text;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => { $('#status').textContent = ''; }, 2200);
  }

  function label(button, text) {
    button.title = text;
    button.setAttribute('aria-label', text);
  }

  const icons = {
    '影视': 'film', '音乐': 'music', '文本办公': 'file', '软件': 'apps', '知识阅读': 'book',
    '工具': 'tool', '技术': 'code', '设计': 'design', '美图壁纸': 'picture', '娱乐游戏': 'game'
  };
  const saved = read('bk_tool_favorites', []);
  const favorites = new Set(Array.isArray(saved) ? saved : []);
  const favoriteButton = $('#favorites');
  let account = null;
  let category = 0;
  let section = 0;
  let group = 0;
  let catalog;
  let sites;
  let groups;
  let shown = 0;

  // 权限变化时重建可见目录，只给当前分组生成卡片。
  function buildCatalog() {
    const power = account?.power ?? 0;
    catalog = link.list.map(({name, tag}) => {
      const sections = tag.map(({tag_name, tag_box}) => ({
        name: tag_name,
        items: tag_box.filter(item => item.power >= 0 && item.power <= power)
      }));
      return {name, sections, items: sections.flatMap(section => section.items)};
    });
    sites = catalog.flatMap(section => section.items);

    const buttons = catalog.map(({name, items}, index) => {
      const button = favoriteButton.cloneNode(true);
      button.removeAttribute('id');
      button.querySelector('use').setAttribute('href', '#i-' + (icons[name] || 'grid'));
      button.querySelector('span').textContent = name;
      button.querySelector('small').textContent = items.length;
      label(button, name);
      button.onclick = () => selectCategory(index);
      return button;
    });
    $('#categories').replaceChildren(...buttons);
    updateFavoriteCount();
  }

  const favoriteKey = item => item.url + '|' + item.title;
  const isFavorite = item => favorites.has(favoriteKey(item));
  function updateFavoriteCount() {
    favoriteButton.querySelector('small').textContent = sites.filter(isFavorite).length;
  }

  function setStar(button, item) {
    const active = isFavorite(item);
    button.setAttribute('aria-pressed', active);
    label(button, (active ? '取消收藏' : '收藏') + item.title);
  }

  function toggleFavorite(button, item) {
    const key = favoriteKey(item);
    if (favorites.has(key)) favorites.delete(key);
    else favorites.add(key);
    if (!save('bk_tool_favorites', [...favorites])) notify('当前浏览器仅能在本页保留收藏');
    updateFavoriteCount();
    if (category === -1 && !search.value.trim()) render();
    else setStar(button, item);
  }

  function expandNav(open) {
    $('aside').classList.toggle('expanded', open);
    $('#expand').setAttribute('aria-expanded', open);
    label($('#expand'), open ? '收起分类' : '展开全部分类');
  }

  function selectCategory(index) {
    category = index;
    section = 0;
    search.value = '';
    expandNav(false);
    render();
    $('aside [aria-current="true"]')?.scrollIntoView({block: 'nearest', inline: 'nearest'});
  }

  favoriteButton.onclick = () => selectCategory(-1);
  label(favoriteButton, '我的收藏');
  $('#expand').onclick = () => expandNav(!$('aside').classList.contains('expanded'));
  $('#collapse').onclick = () => {
    const collapsed = root.classList.toggle('collapsed');
    label($('#collapse'), collapsed ? '展开侧栏' : '收起侧栏');
  };

  function render() {
    const query = search.value.trim().toLowerCase();
    const selected = catalog[category];
    const heading = query ? '搜索结果' : selected?.name ?? '我的收藏';
    $('#heading').textContent = heading;
    $('#clear').hidden = !search.value;
    $('kbd').hidden = !!search.value;
    $('#categories').childNodes.forEach((button, index) => {
      button.setAttribute('aria-current', !query && index === category);
    });
    favoriteButton.setAttribute('aria-current', !query && category === -1);

    let total;
    if (query || !selected) {
      const matches = catalog.map(({name, items}) => ({
        name,
        items: items.filter(item => query
          ? [item.title, item.desc, item.url].some(value => value?.toLowerCase().includes(query))
          : isFavorite(item))
      })).filter(section => section.items.length);
      const all = matches.flatMap(section => section.items);
      groups = [{name: '全部', items: all}, ...matches];
      total = all.length;
      group = 0;
    } else {
      groups = selected.sections;
      total = selected.items.length;
      group = section;
    }
    $('#count').textContent = total + ' 个站点';
    tags.replaceChildren(...groups.map(({name, items}, index) => {
      const button = document.createElement('button');
      button.textContent = name;
      const count = document.createElement('small');
      count.textContent = items.length;
      button.append(count);
      button.onclick = () => showGroup(index);
      return button;
    }));
    showGroup(group);
  }

  function showGroup(index) {
    group = index;
    if (category >= 0 && !search.value.trim()) section = index;
    tags.childNodes.forEach((button, i) => button.setAttribute('aria-current', i === group));
    tags.children[group]?.scrollIntoView({block: 'nearest', inline: 'nearest'});
    cards.replaceChildren();
    shown = 0;
    appendCards();
    const empty = $('#empty');
    empty.hidden = shown > 0;
    if (!shown) {
      empty.textContent = search.value.trim() ? '没有找到匹配的站点，试试其他名称或域名。'
        : category === -1 ? '还没有收藏，点击站点右侧的星标即可加入。' : '当前分组暂无可用站点。';
    }
    window.scrollTo(0, 0);
  }

  // 搜索可能匹配整个目录，分批创建卡片，避免同时请求大量图标。
  function appendCards() {
    const items = groups[group].items;
    const chunk = items.slice(shown, shown + 32);
    const fragment = document.createDocumentFragment();
    chunk.forEach(item => fragment.append(createCard(item)));
    shown += chunk.length;
    cards.append(fragment);
    $('#more').hidden = shown >= items.length;
  }

  function setLogo(logo, item) {
    function fallback() {
      const letter = Array.from(item.title.trim())[0] || '?';
      logo.classList.add('monogram');
      logo.style.setProperty('--hue', (letter.codePointAt(0) * 47) % 360);
      logo.textContent = letter.toUpperCase();
    }
    if (!item.img || /^default.*\.png$/.test(item.img)) return fallback();
    const image = new Image(44, 44);
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.onerror = fallback;
    image.src = 'img/' + item.img;
    logo.append(image);
  }

  function createCard(item) {
    const card = $('#card').content.firstElementChild.cloneNode(true);
    const site = card.querySelector('.site');
    site.href = item.url;
    const host = site.hostname.replace(/^www\./, '');
    const desc = item.desc?.trim() === item.title ? '' : item.desc?.trim();
    site.title = [item.title, desc, host].filter(Boolean).join(' · ');
    card.classList.toggle('advanced', item.power > 0);
    setLogo(card.querySelector('.logo'), item);
    card.querySelector('strong').textContent = item.title;
    card.querySelector('.host').textContent = host;
    card.querySelector('.desc').textContent = desc || '';
    card.classList.toggle('no-desc', !desc);
    card.classList.toggle('has-links', !!item.mark?.length);
    const star = card.querySelector('.star');
    setStar(star, item);
    star.onclick = () => toggleFavorite(star, item);
    if (item.mark?.length) {
      const button = card.querySelector('.links');
      label(button, item.title + '的备用链接');
      button.hidden = false;
      button.onclick = () => openLinks(item);
    }
    return card;
  }

  function openLinks(item) {
    $('#alternate-title').textContent = item.title + ' · 备用链接';
    $('#alternates div').replaceChildren(...item.mark.map(address => {
      const a = document.createElement('a');
      a.target = '_blank';
      a.rel = 'noopener';
      a.href = /^https?:\/\//i.test(address) ? address : 'https://' + address;
      a.textContent = address;
      return a;
    }));
    $('#alternates').showModal();
  }

  $('#more').onclick = appendCards;
  let searchFrame;
  function scheduleSearch() {
    cancelAnimationFrame(searchFrame);
    searchFrame = requestAnimationFrame(render);
  }
  search.addEventListener('input', event => {
    if (!event.isComposing) scheduleSearch();
  });
  // 有些输入法选词时最后一次 input 仍在组词，需在提交后读取最终文字。
  search.addEventListener('compositionend', scheduleSearch);
  $('#clear').onclick = () => {
    search.value = '';
    search.focus();
    render();
  };
  document.addEventListener('keydown', event => {
    if (event.key === '/' && !event.ctrlKey && !event.altKey && !event.metaKey &&
        event.target !== search && !$('dialog[open]')) {
      event.preventDefault();
      search.focus();
      search.select();
    }
  });

  function setCompact(compact) {
    root.classList.toggle('compact', compact);
    $('#grid').setAttribute('aria-pressed', !compact);
    $('#list').setAttribute('aria-pressed', compact);
  }

  $('#grid').onclick = () => { setCompact(false); save('bk_tool_isSimple', 0); };
  $('#list').onclick = () => { setCompact(true); save('bk_tool_isSimple', 1); };
  setCompact(root.classList.contains('compact'));

  function setTheme(light) {
    root.dataset.theme = light ? 'light' : 'dark';
    $('#theme use').setAttribute('href', light ? '#i-moon' : '#i-sun');
    label($('#theme'), light ? '切换深色模式' : '切换浅色模式');
  }

  $('#theme').onclick = () => {
    setTheme(root.dataset.theme !== 'light');
    try { localStorage.setItem('bk_tool_theme', root.dataset.theme); } catch {}
  };
  setTheme(root.dataset.theme === 'light');

  document.querySelectorAll('dialog').forEach(dialog => {
    dialog.querySelectorAll('.close').forEach(button => button.onclick = () => dialog.close());
    dialog.onclick = event => {
      if (event.target !== dialog) return;
      const box = dialog.getBoundingClientRect();
      if (event.clientX < box.left || event.clientX > box.right ||
          event.clientY < box.top || event.clientY > box.bottom) dialog.close();
    };
  });

  // 沿用原有密钥，刷新后恢复公开目录。
  const login = $('#login');
  const password = $('#login input');
  function openLogin(help = false) {
    $('#identity').hidden = !account;
    $('#identity').textContent = account ? '当前身份 · ' + account.name + '（' + account.power + '）' : '';
    $('#logout').hidden = !account;
    $('#login [role="alert"]').hidden = true;
    $('#login details').open = help;
    login.showModal();
  }
  $('#account').onclick = () => openLogin();
  $('#account').oncontextmenu = event => { event.preventDefault(); openLogin(true); };
  login.onclose = () => { password.value = ''; };

  function changeAccount(next) {
    account = next;
    $('#account span').textContent = next ? next.name + ' · ' + next.power : '高级模式';
    label($('#account'), $('#account span').textContent);
    login.close();
    buildCatalog();
    render();
    notify(next ? '已进入高级模式，刷新后退出' : '已退出高级模式');
  }
  $('#logout').onclick = () => changeAccount(null);
  $('#login form').onsubmit = event => {
    event.preventDefault();
    const key = mdbk(password.value);
    const match = link.keylist.find(entry => Object.hasOwn(entry, key));
    if (match) changeAccount({name: match[key], power: match.power});
    else {
      $('#login [role="alert"]').hidden = false;
      password.select();
    }
  };

  const bulletin = $('#bulletin');
  const latest = link.update[0];
  const stamp = new Date(latest.time.replace(/-/g, '/')).getTime() / 1000;
  const badge = $('#notice span');
  badge.hidden = read('bk_notice_tip', {}).lastUpdate >= stamp;
  badge.textContent = latest.content.filter(Boolean).length;

  function updateEntry(note) {
    const block = document.createElement('section');
    const heading = document.createElement('h3');
    heading.textContent = note.date;
    const list = document.createElement('ol');
    for (const content of note.content.filter(Boolean)) {
      const li = document.createElement('li');
      // 本地更新记录包含链接。
      li.innerHTML = content;
      li.querySelectorAll('a').forEach(a => { a.target = '_blank'; a.rel = 'noopener'; });
      list.append(li);
    }
    block.append(heading, list);
    return block;
  }
  $('#notice').onclick = () => {
    badge.hidden = true;
    save('bk_notice_tip', {isclick: true, lastUpdate: stamp, newUpdate: stamp, msgNum: latest.content.length});
    $('.updates').replaceChildren(updateEntry(latest));
    $('#bulletin details').open = false;
    bulletin.removeAttribute('style');
    bulletin.showModal();
    bulletin.scrollTop = 0;
  };
  $('#bulletin details').ontoggle = event => {
    if (event.target.open && !$('.history').childElementCount) {
      $('.history').append(...link.update.slice(1).map(updateEntry));
    }
    bulletin.removeAttribute('style');
  };

  const handle = $('#notice-title');
  handle.onpointerdown = event => {
    if (event.button !== 0) return;
    const rect = bulletin.getBoundingClientRect();
    handle.setPointerCapture(event.pointerId);
    handle.onpointermove = move => {
      const x = rect.left + move.clientX - event.clientX;
      const y = rect.top + move.clientY - event.clientY;
      bulletin.style.margin = '0';
      bulletin.style.left = Math.max(0, Math.min(x, innerWidth - rect.width)) + 'px';
      bulletin.style.top = Math.max(0, Math.min(y, innerHeight - rect.height)) + 'px';
    };
  };
  handle.onlostpointercapture = () => { handle.onpointermove = null; };
  window.addEventListener('resize', () => bulletin.removeAttribute('style'));

  const quote = $('#quote');
  const refresh = $('#refresh');
  function showQuote(data) {
    quote.textContent = data.hitokoto;
    quote.title = [data.hitokoto, data.from].filter(Boolean).join(' —— ');
    quote.href = 'hitokoto.html';
  }
  async function refreshQuote(manual = false) {
    if (refresh.disabled) return;
    refresh.disabled = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch('https://v1.hitokoto.cn/?c=b&c=d&c=e&c=f&c=g&c=h&c=j', {signal: controller.signal});
      const data = await response.json();
      if (!response.ok || !data.hitokoto) throw new Error();
      if (save('bk_tool_hito', data)) {
        showQuote(data);
        save('bk_tool_hito_time', Date.now());
      } else {
        quote.textContent = data.hitokoto;
        quote.removeAttribute('href');
      }
    } catch {
      if (manual) notify('暂时无法获取新语录，请稍后再试');
    } finally {
      clearTimeout(timer);
      refresh.disabled = false;
    }
  }

  buildCatalog();
  render();
  const cached = read('bk_tool_hito', null);
  if (cached?.hitokoto) showQuote(cached);
  refresh.onclick = () => refreshQuote(true);
  if (!cached?.hitokoto || Date.now() - read('bk_tool_hito_time', 0) > 3600000) {
    window.addEventListener('load', () => refreshQuote(), {once: true});
  }
})();

(() => {
  'use strict';
  const repository = 'Tmags-ai/niimbot-custom-label-studio';
  const api = 'https://api.github.com/repos/' + repository;
  const github = 'https://github.com/' + repository;
  const baseline = '62b4c515e450d02b64da3bfdd0a1c891d9b1e60e';
  const baselineRun = 223;
  const baselineCreated = '2026-12-18T04:52:52Z';
  const cacheKey = 'niimbot-successful-releases-v2';
  const dateLabel = value => new Intl.DateTimeFormat(undefined, {
    year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC'
  }).format(new Date(value));
  // Assign one version to each distinct successfully published commit.
  const releaseVersion = run => 'v1.0.' + run.releaseIndex;
  const validRun = run => run.conclusion === 'success' &&
    run.path === 'dynamic/pages/pages-build-deployment' && run.head_branch === 'main' &&
    run.run_number >= baselineRun && /^[a-f0-9]{40}$/.test(run.head_sha) &&
    Number.isFinite(Date.parse(run.updated_at));
  async function getJson(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) throw new Error('GitHub returned ' + response.status);
    return response.json();
  }
  function numberReleases(rawRuns) {
    const unique = new Map();
    const chronological = rawRuns.filter(validRun).sort((a, b) => a.run_number - b.run_number);
    for (const run of chronological) {
      if (!unique.has(run.head_sha)) unique.set(run.head_sha, run);
    }
    const runs = [...unique.values()];
    // Never silently renumber a partial history.
    if (runs[0]?.head_sha !== baseline) throw new Error('Release history is incomplete');
    return runs.map((run, releaseIndex) => ({ ...run, releaseIndex })).reverse();
  }
  async function publishedRuns() {
    const query = '/actions/runs?per_page=100&branch=main&status=success&created=' +
      encodeURIComponent('>=' + baselineCreated);
    const runs = [];
    for (let page = 1; ; page++) {
      const data = await getJson(api + query + '&page=' + page);
      if (!Array.isArray(data.workflow_runs)) throw new Error('Invalid publication history');
      runs.push(...data.workflow_runs);
      if (runs.length >= data.total_count) break;
      if (data.workflow_runs.length < 100 || page === 10) {
        throw new Error('Release history requires a new numbering checkpoint');
      }
    }
    return numberReleases(runs);
  }
  function storedReleases() {
    try {
      const cache = JSON.parse(sessionStorage.getItem(cacheKey) || 'null');
      if (cache && Array.isArray(cache.runs) && cache.runs.length &&
          cache.runs.every((run, index) => validRun(run) && run.releaseIndex === cache.runs.length - 1 - index) &&
          cache.runs.at(-1).head_sha === baseline) return cache;
    } catch {}
    return null;
  }
  async function releases() {
    const cache = storedReleases();
    if (cache && Date.now() - cache.checked < 60000) return { runs: cache.runs, cached: false };
    try {
      const runs = await publishedRuns();
      try { sessionStorage.setItem(cacheKey, JSON.stringify({ checked: Date.now(), runs })); } catch {}
      return { runs, cached: false };
    } catch (error) {
      if (cache?.runs.length) return { runs: cache.runs, cached: true };
      throw error;
    }
  }
  function commitTitle(message) {
    return String(message || 'Published Studio update').split(/\r?\n/)[0];
  }
  function addLink(parent, label, href) {
    const link = document.createElement('a');
    link.textContent = label;
    link.href = href;
    parent.append(link);
  }
  async function showHistory(container, runs) {
    const head = runs[0];
    let commits = [];
    try {
      commits = await getJson(api + '/commits?sha=' + head.head_sha + '&per_page=100');
      if (!Array.isArray(commits)) commits = [];
    } catch {}
    const fragment = document.createDocumentFragment();
    runs.forEach((run, index) => {
      if (run.head_sha === baseline) return;
      const previous = runs[index + 1];
      const start = commits.findIndex(commit => commit.sha === run.head_sha);
      const end = previous ? commits.findIndex(commit => commit.sha === previous.head_sha) : -1;
      const messages = start >= 0 && end > start ?
        commits.slice(start, end).map(commit => commitTitle(commit.commit?.message)) :
        [commitTitle(run.head_commit?.message)];
      const article = document.createElement('article');
      const title = document.createElement('h2');
      title.textContent = releaseVersion(run) + (index === 0 ? ' · Latest release' : '');
      article.append(title);
      const date = document.createElement('time');
      date.dateTime = run.updated_at;
      date.textContent = dateLabel(run.updated_at) + ' (UTC)';
      article.append(date);
      const list = document.createElement('ul');
      for (const message of new Set(messages)) {
        const item = document.createElement('li');
        item.textContent = message;
        list.append(item);
      }
      article.append(list);
      addLink(article, 'View release changes on GitHub', previous ?
        github + '/compare/' + previous.head_sha + '...' + run.head_sha :
        github + '/commit/' + run.head_sha);
      fragment.append(article);
    });
    container.replaceChildren(fragment);
  }
  async function init() {
    const badge = document.getElementById('appVersion');
    const releaseDate = document.getElementById('appReleaseDate');
    const history = document.getElementById('releaseHistory');
    const status = document.getElementById('releaseStatus');
    try {
      const { runs, cached } = await releases();
      const current = runs[0];
      if (badge) badge.textContent = 'Studio ' + releaseVersion(current);
      if (releaseDate) {
        releaseDate.dateTime = current.updated_at;
        releaseDate.textContent = 'Released ' + dateLabel(current.updated_at) + (cached ? ' (last checked)' : '');
      }
      if (status) status.textContent = cached ?
        'Showing the last verified release history. GitHub is temporarily unavailable.' :
        'Published updates, newest first. Dates use UTC.';
      if (history) await showHistory(history, runs);
    } catch {
      if (badge) badge.textContent = 'Studio version temporarily unavailable';
      if (releaseDate) releaseDate.textContent = 'Release date unavailable';
      if (status) status.textContent = 'Live release history is temporarily unavailable. The release notes below are still available.';
    }
  }
  init();
})();

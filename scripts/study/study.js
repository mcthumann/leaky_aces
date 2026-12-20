const options = document.querySelector('.choices');
const result = document.querySelector('[role="status"]');
const answer = document.querySelector('details');
options.hidden = false;
for (const choice of options.children) {
  choice.addEventListener('click', () => {
    for (const button of options.children) {
      button.disabled = true;
      button.classList.toggle('picked', button === choice);
    }
    result.textContent = choice.dataset.correct === 'true' ? 'Correct' : 'Your pick was ' + choice.textContent;
    answer.open = true;
  });
}
answer.addEventListener('toggle', () => {
  answer.querySelector('summary').textContent = answer.open ? 'Hide answer' : 'Show answer';
});

const share = document.querySelector('#share');
share.hidden = false;
share.addEventListener('click', async () => {
  const url = document.querySelector('link[rel="canonical"]').href;
  try {
    await navigator.clipboard.writeText(url);
    share.textContent = 'Link copied';
  } catch {
    window.prompt('Copy this link', url);
  }
});

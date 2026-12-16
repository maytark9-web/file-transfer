/* Keep the first-visit gate from flashing on a reload in this tab. */
try {
  if (sessionStorage.getItem('kino_beta_entered') === '1') {
    document.documentElement.classList.add('kb-gate-passed');
    document.addEventListener('DOMContentLoaded', function () { document.body.classList.remove('kb-gate-on'); }, {once:true});
  }
} catch (e) {}

fetch('https://maytark-ai.maytark.workers.dev/api/chat').then(function(r){return r.json();}).then(function(j){document.title='h-ok';}).catch(function(){document.title='h-err';});

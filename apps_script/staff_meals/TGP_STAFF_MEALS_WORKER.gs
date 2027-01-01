// Script Properties: STAFF_MEALS_WORKER_URL, STAFF_MEALS_JOB_SECRET.
// Run installStaffMealsWorker only after production verification and Telegram setup.
function installStaffMealsWorker() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'staffMealsWorker').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('staffMealsWorker').timeBased().everyMinutes(5).create();
}
function staffMealsWorker() {
  const p = PropertiesService.getScriptProperties();
  const url = p.getProperty('STAFF_MEALS_WORKER_URL'), secret = p.getProperty('STAFF_MEALS_JOB_SECRET');
  if (!url || !/^https:\/\//.test(url) || !secret) throw new Error('Missing worker configuration');
  const r = UrlFetchApp.fetch(url, {method:'post',headers:{Authorization:'Bearer '+secret},followRedirects:false,muteHttpExceptions:true});
  if (r.getResponseCode() !== 200) throw new Error('Staff meals worker HTTP '+r.getResponseCode());
}

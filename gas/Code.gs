// 旅行手帳照片服務。以部署者（Drive 擁有者）身分執行，任何人都能呼叫，
// 所以每個請求都要：Firestore 用呼叫者的 ID token 讀得到旅程 → 是成員 → 日期合法。
// 檢查函式在 validate.gs。

var FIRESTORE_DOCS = 'https://firestore.googleapis.com/v1/projects/travel-planner-d5997/databases/(default)/documents/';

function doPost(e) {
  try {
    var req = JSON.parse(e.postData.contents);
    checkId(req.tripId);
    if (typeof req.idToken !== 'string') throw new Error('forbidden');

    // 只有 Firestore 回 200（token 有效、規則允許、文件存在）才相信 token 內容。
    var trip = parseTripDoc(firestoreGet_('trips/' + req.tripId, req.idToken));
    var email = callerEmail(tokenPayload_(req.idToken));
    checkMember(trip, email);
    checkDate(trip, req.date);
    var path = dayFolderPath(trip.name, req.tripId, req.date);

    if (req.action === 'upload') return json_({ ok: true, driveFileId: upload_(path, req) });
    if (req.action === 'delete') {
      deletePhoto_(trip, email, path, req);
      return json_({ ok: true });
    }
    throw new Error('bad action');
  } catch (err) {
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function upload_(path, req) {
  if (typeof req.base64 !== 'string' || !req.base64) throw new Error('bad file');
  var name = typeof req.fileName === 'string' && req.fileName ? req.fileName.slice(0, 200) : 'photo.jpg';
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var folder;
  try {
    folder = findFolder_(path, true);
  } finally {
    lock.releaseLock();
  }
  var blob = Utilities.newBlob(Utilities.base64Decode(req.base64), 'image/jpeg', name);
  var file = folder.createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getId();
}

function deletePhoto_(trip, email, path, req) {
  checkId(req.photoId);
  var photoPath = 'trips/' + req.tripId + '/days/' + req.date + '/photos/' + req.photoId;
  var photo = parsePhotoDoc(firestoreGet_(photoPath, req.idToken));
  checkCanDelete(trip, photo, email);

  var dayFolder = findFolder_(path, false);
  if (!dayFolder) throw new Error('forbidden');
  var file;
  try {
    file = DriveApp.getFileById(photo.driveFileId);
  } catch (err) {
    throw new Error('forbidden');
  }
  var parentIds = [];
  var parents = file.getParents();
  while (parents.hasNext()) parentIds.push(parents.next().getId());
  checkFileInFolder(parentIds, dayFolder.getId());
  file.setTrashed(true);
}

/** 從「我的雲端硬碟」根目錄逐層找資料夾；create 為 true 時不存在就建立，否則回 null。 */
function findFolder_(names, create) {
  var folder = DriveApp.getRootFolder();
  for (var i = 0; i < names.length; i++) {
    var it = folder.getFoldersByName(names[i]);
    if (it.hasNext()) folder = it.next();
    else if (create) folder = folder.createFolder(names[i]);
    else return null;
  }
  return folder;
}

function firestoreGet_(docPath, idToken) {
  var res = UrlFetchApp.fetch(FIRESTORE_DOCS + docPath, {
    method: 'get',
    headers: { Authorization: 'Bearer ' + idToken },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('forbidden');
  return JSON.parse(res.getContentText());
}

/** JWT 中間那段（base64url）→ 物件。簽章已由 Firestore 驗證過同一個 token。 */
function tokenPayload_(idToken) {
  var parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('forbidden');
  var b64 = parts[1];
  while (b64.length % 4) b64 += '=';
  return JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(b64)).getDataAsString('UTF-8'));
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

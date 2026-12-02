// 旅行手帳照片服務。以部署者（Drive 擁有者）身分執行，任何人都能呼叫，
// 所以每個請求都要：Firestore 用呼叫者的 ID token 讀得到旅程 → 是成員 → 日期合法。
// 檢查函式在 validate.gs。

var FIRESTORE_DOCS = 'https://firestore.googleapis.com/v1/projects/travel-planner-d5997/databases/(default)/documents/';

function doPost(e) {
  try {
    var req;
    try {
      req = JSON.parse(e.postData.contents);
    } catch (err) {
      throw new Error('bad request');
    }
    checkId(req.tripId);
    if (typeof req.idToken !== 'string') throw new Error('forbidden');

    // 只有 Firestore 回 200（token 有效、規則允許、文件存在）才相信 token 內容。
    var trip = parseTripDoc(firestoreGet_('trips/' + req.tripId, req.idToken));
    var email = callerEmail(tokenPayload_(req.idToken));
    checkMember(trip, email);
    checkDate(trip, req.date);

    if (req.action === 'upload') return json_({ ok: true, driveFileId: upload_(trip, email, req) });
    if (req.action === 'delete') {
      deletePhoto_(trip, email, req);
      return json_({ ok: true });
    }
    throw new Error('bad request');
  } catch (err) {
    var code = publicError(err);
    if (code === 'server error') console.error(err && err.stack ? err.stack : err);
    return json_({ ok: false, error: code });
  }
}

function upload_(trip, email, req) {
  if (typeof req.base64 !== 'string' || !req.base64) throw new Error('bad request');
  checkSize(req.base64);
  var bytes;
  try {
    bytes = Utilities.base64Decode(req.base64);
  } catch (err) {
    throw new Error('not image');
  }
  checkJpeg(bytes);
  var name = typeof req.fileName === 'string' && req.fileName ? req.fileName.slice(0, 200) : 'photo.jpg';

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var folder;
  try {
    folder = dayFolder_(trip, req.tripId, req.date, true);
  } finally {
    lock.releaseLock();
  }
  var file = folder.createFile(Utilities.newBlob(bytes, 'image/jpeg', name));
  file.setDescription(email); // 刪除時用來判斷誰上傳的（見 checkCanTrashFile）
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getId();
}

function deletePhoto_(trip, email, req) {
  checkId(req.photoId);
  var photoPath = 'trips/' + req.tripId + '/days/' + req.date + '/photos/' + req.photoId;
  var photo = parsePhotoDoc(firestoreGet_(photoPath, req.idToken));
  checkCanDelete(trip, photo, email);

  var file;
  try {
    file = DriveApp.getFileById(photo.driveFileId);
  } catch (err) {
    // 檔案已經不存在（或擁有者讀不到）：沒有東西可丟，回成功讓 App 刪掉 photo 文件。
    // 這時已確認是成員、日期合法、photo 文件讀得到且呼叫者是其上傳者或擁有者。
    return;
  }
  var folder = dayFolder_(trip, req.tripId, req.date, false);
  if (!folder) throw new Error('forbidden');
  var parentIds = [];
  var parents = file.getParents();
  while (parents.hasNext()) parentIds.push(parents.next().getId());
  checkFileInFolder(parentIds, folder.getId());
  // 授權看檔案上記錄的上傳者，不信任用戶端寫的 photo 文件。
  checkCanTrashFile(trip, file.getDescription(), email);
  file.setTrashed(true);
}

/**
 * 我的雲端硬碟/旅行手帳/{旅程名稱}_{tripId}/{date}。
 * 旅程資料夾以 `_{tripId}` 結尾辨識（改名後仍找得到舊的）。create 為 false 時找不到回 null。
 */
function dayFolder_(trip, tripId, date, create) {
  var path = dayFolderPath(trip.name, tripId, date);
  var root = childFolder_(DriveApp.getRootFolder(), path[0], create);
  if (!root) return null;

  var tripFolder = null;
  var it = root.getFolders();
  while (it.hasNext()) {
    var f = it.next();
    if (isTripFolderName(f.getName(), tripId)) {
      tripFolder = f;
      break;
    }
  }
  if (!tripFolder) {
    if (!create) return null;
    tripFolder = root.createFolder(path[1]);
  }
  return childFolder_(tripFolder, path[2], create);
}

function childFolder_(parent, name, create) {
  var it = parent.getFoldersByName(name);
  if (it.hasNext()) return it.next();
  return create ? parent.createFolder(name) : null;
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

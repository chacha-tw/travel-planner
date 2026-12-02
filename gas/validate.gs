// 純檢查函式：不使用任何 GAS API，測試會用 node:vm 直接載入這個檔案。
// 任何檢查不通過都丟錯，Code.gs 會把錯誤訊息回給前端。

var ROOT_FOLDER_NAME = '旅行手帳';

function fieldString_(fields, key) {
  var v = fields[key];
  if (!v || typeof v.stringValue !== 'string') throw new Error('missing field ' + key);
  return v.stringValue;
}

function docFields_(doc) {
  if (!doc || typeof doc !== 'object' || !doc.fields || typeof doc.fields !== 'object') {
    throw new Error('not a document');
  }
  return doc.fields;
}

/** Firestore REST 的旅程文件 → 需要用到的欄位；缺欄位就丟錯。 */
function parseTripDoc(doc) {
  var f = docFields_(doc);
  var members = f.memberEmails && f.memberEmails.arrayValue;
  if (!members) throw new Error('missing field memberEmails');
  var memberEmails = (members.values || []).map(function (v) {
    if (typeof v.stringValue !== 'string') throw new Error('bad memberEmails');
    return v.stringValue.toLowerCase();
  });
  return {
    name: fieldString_(f, 'name'),
    startDate: fieldString_(f, 'startDate'),
    endDate: fieldString_(f, 'endDate'),
    ownerEmail: fieldString_(f, 'ownerEmail').toLowerCase(),
    memberEmails: memberEmails,
  };
}

/** Firestore REST 的照片文件 → { driveFileId, uploadedBy }。 */
function parsePhotoDoc(doc) {
  var f = docFields_(doc);
  return {
    driveFileId: fieldString_(f, 'driveFileId'),
    uploadedBy: fieldString_(f, 'uploadedBy').toLowerCase(),
  };
}

/** ID token 的 payload → 小寫 email；email 沒驗證過就拒絕。 */
function callerEmail(payload) {
  if (!payload || payload.email_verified !== true || typeof payload.email !== 'string' || !payload.email) {
    throw new Error('forbidden');
  }
  return payload.email.toLowerCase();
}

/** tripId / photoId 會拼進網址與資料夾名稱，只接受英數、底線、連字號。 */
function checkId(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new Error('bad request');
}

function checkMember(trip, email) {
  if (trip.memberEmails.indexOf(email.toLowerCase()) === -1) throw new Error('forbidden');
}

/** YYYY-MM-DD、真的有這一天、且在旅程起訖內。 */
function checkDate(trip, date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('bad date');
  var d = new Date(date + 'T00:00:00Z');
  if (isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) throw new Error('bad date');
  if (date < trip.startDate || date > trip.endDate) throw new Error('bad date');
}

/** 只有上傳者或旅程擁有者可以刪。 */
function checkCanDelete(trip, photo, email) {
  var e = email.toLowerCase();
  if (photo.uploadedBy.toLowerCase() !== e && trip.ownerEmail.toLowerCase() !== e) throw new Error('forbidden');
}

function dayFolderPath(tripName, tripId, date) {
  return [ROOT_FOLDER_NAME, tripName + '_' + tripId, date];
}

/** 檔案的上層資料夾必須包含這一天的資料夾，防止偽造的 driveFileId 刪到擁有者其他檔案。 */
function checkFileInFolder(parentIds, dayFolderId) {
  if (parentIds.indexOf(dayFolderId) === -1) throw new Error('forbidden');
}

/**
 * 刪 Drive 檔案的授權看「檔案上記錄的上傳者」（上傳時寫在檔案說明），不看 photo 文件：
 * photo 文件是用戶端寫的，成員可以偽造 uploadedBy 是自己、driveFileId 指向別人的照片。
 * 沒有記錄上傳者的檔案只有旅程擁有者能刪。
 */
function checkCanTrashFile(trip, fileUploader, email) {
  var e = email.toLowerCase();
  var up = typeof fileUploader === 'string' ? fileUploader.trim().toLowerCase() : '';
  if (trip.ownerEmail.toLowerCase() === e) return;
  if (!up || up !== e) throw new Error('forbidden');
}

/** 旅程資料夾以結尾的 `_{tripId}` 辨識，旅程改名後舊資料夾仍找得到。 */
function isTripFolderName(name, tripId) {
  var suffix = '_' + tripId;
  return name.length > suffix.length && name.slice(-suffix.length) === suffix;
}

/** 解碼後的內容必須以 JPEG 開頭 FF D8 FF（GAS 的位元組是有號數，先 & 0xff）。 */
function checkJpeg(bytes) {
  if (!bytes || bytes.length < 3 ||
      (bytes[0] & 0xff) !== 0xff || (bytes[1] & 0xff) !== 0xd8 || (bytes[2] & 0xff) !== 0xff) {
    throw new Error('not image');
  }
}

var MAX_BASE64_CHARS = 4000000;

/** base64 字串太長就拒絕（前端壓縮後約 1MB，這是防濫用上限）。 */
function checkSize(base64) {
  if (typeof base64 !== 'string' || base64.length > MAX_BASE64_CHARS) throw new Error('too large');
}

var PUBLIC_ERRORS = ['forbidden', 'bad date', 'bad request', 'not image', 'too large'];

/** 只把已知的錯誤碼回給呼叫者，其他一律 'server error'（細節只寫進記錄）。 */
function publicError(err) {
  var msg = err && typeof err === 'object' && typeof err.message === 'string' ? err.message : '';
  return PUBLIC_ERRORS.indexOf(msg) !== -1 ? msg : 'server error';
}

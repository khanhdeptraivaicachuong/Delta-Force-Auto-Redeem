/* content_bridge.js — chạy trong ISOLATED world
 *
 * Nhiệm vụ: cầu nối giữa popup và content_main (MAIN world).
 *  - Nhận danh sách code từ popup qua chrome.runtime.onMessage.
 *  - Redeem tuần tự từng code: gửi CustomEvent 'df-redeem-run' sang MAIN world,
 *    chờ 'df-redeem-done', rồi báo kết quả về popup qua chrome.runtime.sendMessage.
 *  - Hỗ trợ dừng giữa chừng (stop).
 *
 * Hai world không chia sẻ JS object, nhưng đều thấy CustomEvent trên window.
 */
(function () {
  if (window.__dfBridgeInstalled) return;
  window.__dfBridgeInstalled = true;

  let stopFlag = false;
  let running = false;

  function sendToPopup(payload) {
    try {
      chrome.runtime.sendMessage(payload);
    } catch (e) {
      /* popup có thể đã đóng — bỏ qua */
    }
  }

  function redeemOneViaMain(code) {
    const reqId = Math.random().toString(36).slice(2) + Date.now().toString(36);
    return new Promise((resolve) => {
      const handler = function (e) {
        const d = e.detail || {};
        if (d.reqId === reqId) {
          window.removeEventListener("df-redeem-done", handler);
          resolve(d.result);
        }
      };
      window.addEventListener("df-redeem-done", handler);
      window.dispatchEvent(
        new CustomEvent("df-redeem-run", { detail: { code, reqId } })
      );
    });
  }

  async function runBatch(codes, delayMs) {
    running = true;
    stopFlag = false;
    sendToPopup({ type: "batch-start", total: codes.length });

    let done = 0;
    for (const code of codes) {
      if (stopFlag) {
        sendToPopup({ type: "result", code, result: { code: -1, msg: "Đã dừng." }, stopped: true });
        continue;
      }
      sendToPopup({ type: "progress", done, total: codes.length, current: code });

      let result;
      try {
        result = await redeemOneViaMain(code);
      } catch (err) {
        result = { code: -1, msg: "Lỗi: " + (err && err.message ? err.message : String(err)) };
      }
      done++;
      sendToPopup({ type: "result", code, result, done, total: codes.length });

      // Delay giữa các code để tránh bị chặn (trừ code cuối)
      if (!stopFlag && done < codes.length) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
    }

    running = false;
    sendToPopup({ type: "batch-done", done, total: codes.length });
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === "redeem-batch") {
      if (running) {
        sendResponse({ ok: false, error: "Đang chạy batch khác." });
        return true;
      }
      runBatch(msg.codes, msg.delayMs || 1200);
      sendResponse({ ok: true });
    } else if (msg.type === "stop") {
      stopFlag = true;
      sendResponse({ ok: true });
    } else if (msg.type === "ping") {
      // Kiểm tra bridge còn sống (popup kiểm tra tab hợp lệ)
      sendResponse({ ok: true, url: location.href });
    }
    return true;
  });
})();

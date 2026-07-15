/* content_main.js — chạy trong MAIN world (cùng context JS với trang)
 *
 * Nhiệm vụ:
 *  1. Patch XMLHttpRequest (và fetch) MỘT LẦN để chặn response của request
 *     RedeemCDKey, lưu vào window.__dfRedeemResults[code].
 *  2. Lắng nghe CustomEvent 'df-redeem-run' do bridge gửi, thực hiện redeem
 *     1 code bằng cách set ô input + click nút "Đổi" (trang tự ký signature),
 *     rồi trả kết quả qua CustomEvent 'df-redeem-done'.
 *
 * Phải chạy ở MAIN world vì cần patch prototype XHR của trang và trigger
 * đúng event mà SDK của trang nghe (React/axios dùng XHR).
 */
(function () {
  if (window.__dfRedeemInstalled) return;
  window.__dfRedeemInstalled = true;
  window.__dfRedeemResults = {};

  /* ---- 1. Patch XHR để bắt response RedeemCDKey ---- */
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url) {
    this.__dfUrl = url;
    return origOpen.apply(this, arguments);
  };
  XMLHttpRequest.prototype.send = function (body) {
    this.addEventListener("load", function () {
      try {
        const u = this.__dfUrl || "";
        if (u.indexOf("RedeemCDKey") !== -1) {
          const m = u.match(/[?&]cdkey=([^&]+)/);
          const key = m ? decodeURIComponent(m[1]) : "unknown";
          let resp;
          try {
            resp = JSON.parse(this.responseText);
          } catch (e) {
            resp = { code: -1, msg: "Phản hồi không phải JSON", raw: this.responseText };
          }
          window.__dfRedeemResults[key] = resp;
        }
      } catch (e) {
        /* bỏ qua */
      }
    });
    return origSend.apply(this, arguments);
  };

  /* ---- 2. Hàm redeem 1 code qua UI thật ---- */
  async function redeemOne(code) {
    const input = document.querySelector(".spr.exc-input");
    const btn = document.querySelector(".spr.btn-exchange");
    if (!input || !btn) {
      return {
        code: -1,
        msg: "Không tìm thấy ô nhập code / nút 'Đổi'. Hãy chắc chắn đã đăng nhập và đang ở trang đổi quà.",
      };
    }
    delete window.__dfRedeemResults[code];

    // Set giá trị input bằng native setter để React nhận diện sự thay đổi
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value"
    ).set;
    setter.call(input, code);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));

    // Click nút "Đổi" → trang tự sinh chữ ký & gửi request
    btn.click();

    // Chờ kết quả tối đa 12s
    const start = Date.now();
    while (Date.now() - start < 12000) {
      if (window.__dfRedeemResults[code] !== undefined) {
        return window.__dfRedeemResults[code];
      }
      await new Promise((r) => setTimeout(r, 120));
    }
    return { code: -1, msg: "Quá thời gian chờ phản hồi (12s)." };
  }

  /* ---- 3. Lắng nghe lệnh redeem từ bridge ---- */
  window.addEventListener("df-redeem-run", async function (e) {
    const { code, reqId } = e.detail || {};
    let result;
    try {
      result = await redeemOne(code);
    } catch (err) {
      result = { code: -1, msg: "Lỗi: " + (err && err.message ? err.message : String(err)) };
    }
    window.dispatchEvent(
      new CustomEvent("df-redeem-done", { detail: { reqId, code, result } })
    );
  });

  /* Báo cho bridge biết MAIN-world đã sẵn sàng */
  window.dispatchEvent(new CustomEvent("df-main-ready"));
})();

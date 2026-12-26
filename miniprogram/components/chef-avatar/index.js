// 首页女厨师头像（Notion About 白板线稿风）：白脸黑墨线 + 厨师帽/丸子头 + 绿围裙领 + 黄木勺挥手；随「说话」嘴巴张合、眨眼、歪头点头、挥手律动
// 用 Canvas 2D 逐帧绘制，小尺寸即可看清；页面隐藏/组件销毁时自动停止动画。
const INK = "#242220";
const HAIR = "#242220";

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function ellipsePath(ctx, x, y, rx, ry) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, Math.max(0.01, ry / rx));
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.restore();
}

function circlePath(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
}

function drawSparkle(ctx, x, y, r, alpha, color) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color || "#FFC24B";
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x + r * 0.22, y - r * 0.22, x + r, y);
  ctx.quadraticCurveTo(x + r * 0.22, y + r * 0.22, x, y + r);
  ctx.quadraticCurveTo(x - r * 0.22, y + r * 0.22, x - r, y);
  ctx.quadraticCurveTo(x - r * 0.22, y - r * 0.22, x, y - r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

Component({
  properties: {
    // 头像边长（rpx）
    size: { type: Number, value: 104 }
  },

  lifetimes: {
    ready() {
      this._retry = 0;
      this.initCanvas();
    },
    detached() {
      this.stopAnim();
      this._inited = false;
      this._canvas = null;
      this._ctx = null;
    }
  },

  pageLifetimes: {
    show() {
      this.startAnim();
    },
    hide() {
      this.stopAnim();
    }
  },

  methods: {
    initCanvas() {
      if (this._inited) return;
      this.createSelectorQuery()
        .select("#chefCanvas")
        .fields({ node: true, size: true })
        .exec((res) => {
          const r = res && res[0];
          if (!r || !r.node || !r.width) {
            // 节点刚渲染尚未测量到尺寸，稍后重试
            if (this._retry < 8) {
              this._retry += 1;
              setTimeout(() => this.initCanvas(), 80);
            }
            return;
          }
          const canvas = r.node;
          const ctx = canvas.getContext("2d");
          let dpr = 2;
          try {
            const info = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
            dpr = info.pixelRatio || 2;
          } catch (e) {
            dpr = 2;
          }
          canvas.width = Math.round(r.width * dpr);
          canvas.height = Math.round(r.height * dpr);
          this._canvas = canvas;
          this._ctx = ctx;
          this._w = r.width;
          this._h = r.height;
          this._dpr = dpr;
          this._inited = true;
          this.draw(0);
          this.startAnim();
        });
    },

    startAnim() {
      if (!this._inited || !this._canvas || this._running) return;
      this._running = true;
      this._t0 = Date.now();
      const loop = () => {
        if (!this._running) return;
        this.draw(Date.now() - this._t0);
        this._raf = this._canvas.requestAnimationFrame(loop);
      };
      this._raf = this._canvas.requestAnimationFrame(loop);
    },

    stopAnim() {
      this._running = false;
      if (this._canvas && this._raf) {
        try {
          this._canvas.cancelAnimationFrame(this._raf);
        } catch (e) {}
      }
      this._raf = null;
    },

    // 按 100×100 画布坐标绘制女厨师（线稿 + 品牌绿 + 勺子黄）
    draw(t) {
      const ctx = this._ctx;
      if (!ctx) return;
      const w = this._w;
      const h = this._h;
      ctx.setTransform(this._dpr, 0, 0, this._dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const k = Math.min(w, h) / 100;
      ctx.save();
      ctx.scale(k, k);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";

      // 1. 奶油底圆角块
      roundRect(ctx, 2, 2, 96, 96, 31);
      ctx.fillStyle = "#fff8ec";
      ctx.fill();

      // 2. 呼吸的小星与小点
      const tw = 0.45 + 0.4 * Math.abs(Math.sin(t / 680));
      drawSparkle(ctx, 15, 19, 4.4, tw, "#FFC24B");
      drawSparkle(ctx, 89, 76, 3.6, 0.95 - tw * 0.45, "#2FB57A");
      ctx.save();
      ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t / 520 + 0.8);
      ctx.fillStyle = "#FF8D7E";
      circlePath(ctx, 86, 24, 2.0);
      ctx.fill();
      ctx.restore();

      // 3. 整体：上下轻浮 + 轻微歪头
      const bob = Math.sin(t / 500) * 1.1;
      const tilt = Math.sin(t / 1050) * 0.045;
      ctx.save();
      ctx.translate(44, 66);
      ctx.rotate(tilt);
      ctx.translate(-44, -66 + bob);

      // 3.0 脖子：先铺肤色颈部，确保任何歪头/浮动时头与身体始终相连、不出现缝隙
      roundRect(ctx, 38.5, 66, 13, 22, 5);
      ctx.fillStyle = "#FFFDF6";
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      // 3.1 身体一角：白厨师服 + 绿围裙领（领口上提，与头部重叠衔接）
      ctx.beginPath();
      ctx.moveTo(24, 100);
      ctx.quadraticCurveTo(27, 83, 40, 78);
      ctx.lineTo(52, 78);
      ctx.quadraticCurveTo(66, 83, 69, 100);
      ctx.closePath();
      ctx.fillStyle = "#FFFFFF";
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      // 绿色背带与扣子
      ctx.strokeStyle = "#2FB57A";
      ctx.lineWidth = 3.4;
      ctx.beginPath();
      ctx.moveTo(38, 82);
      ctx.lineTo(41, 98);
      ctx.moveTo(54, 82);
      ctx.lineTo(51, 98);
      ctx.stroke();
      ctx.fillStyle = "#FFC24B";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.4;
      circlePath(ctx, 41.5, 88, 1.6);
      ctx.fill();
      ctx.stroke();
      circlePath(ctx, 50.5, 88, 1.6);
      ctx.fill();
      ctx.stroke();

      // 3.2 挥手的小手 + 黄木勺（肩部旋转）
      const wave = Math.sin(t / 300) * 0.34 + Math.sin(t / 150) * 0.08;
      ctx.save();
      ctx.translate(62, 87);
      ctx.rotate(wave);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(9, -7, 10, -20);
      ctx.stroke();
      // 木勺：黑边 + 黄柄黄头
      ctx.beginPath();
      ctx.moveTo(10, -20);
      ctx.lineTo(17, -36);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5.2;
      ctx.stroke();
      ctx.strokeStyle = "#FFC24B";
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.save();
      ctx.translate(18.5, -39);
      ctx.rotate(0.42);
      ellipsePath(ctx, 0, 0, 3.9, 5.4);
      ctx.fillStyle = "#FFC24B";
      ctx.fill();
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.1;
      ctx.stroke();
      ctx.restore();
      // 小手
      ctx.fillStyle = "#FFFDF6";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.1;
      circlePath(ctx, 10, -20, 3.5);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      // 挥手动作线
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.6;
      const mo = Math.sin(t / 300) * 1.6;
      ctx.beginPath();
      ctx.moveTo(85, 44 + mo);
      ctx.quadraticCurveTo(89, 40 + mo, 88, 35 + mo);
      ctx.moveTo(91, 47 + mo);
      ctx.quadraticCurveTo(95, 43 + mo, 94, 38 + mo);
      ctx.stroke();

      // 头部整体下移，与领口/脖颈自然叠合（头身一体，不分离）
      ctx.save();
      ctx.translate(0, 6);

      // 3.3 丸子头（右上 + 薄荷发圈）
      ctx.fillStyle = HAIR;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      circlePath(ctx, 68.5, 33, 8.2);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#2FB57A";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(68.5, 33, 6.3, Math.PI * 0.72, Math.PI * 1.22);
      ctx.stroke();

      // 3.4 后脑头发
      ctx.fillStyle = HAIR;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.4;
      circlePath(ctx, 45, 48, 24.5);
      ctx.fill();
      ctx.stroke();

      // 3.5 脸（奶油白，黑线勾边）
      ctx.fillStyle = "#FFFDF6";
      circlePath(ctx, 45, 53, 20.8);
      ctx.fill();
      ctx.stroke();

      // 3.6 刘海（裁剪在脸内）
      ctx.save();
      circlePath(ctx, 45, 53, 20.8);
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(24.5, 58);
      ctx.bezierCurveTo(23, 36, 33, 29, 45, 29);
      ctx.bezierCurveTo(58, 29, 67, 36, 66.5, 58);
      ctx.lineTo(66, 47);
      ctx.bezierCurveTo(61, 44, 57, 45, 54, 49);
      ctx.bezierCurveTo(51, 43, 46, 42, 44, 46);
      ctx.bezierCurveTo(41, 41, 37, 41, 34, 46);
      ctx.bezierCurveTo(31, 43.5, 28, 44, 25, 47);
      ctx.closePath();
      ctx.fillStyle = HAIR;
      ctx.fill();
      ctx.restore();

      // 3.7 厨师帽（三朵云 + 帽箍）
      const hatShapes = [
        (c) => circlePath(c, 34, 19.5, 8.6),
        (c) => circlePath(c, 45.5, 15, 10.4),
        (c) => circlePath(c, 57, 19.5, 8.6),
        (c) => roundRect(c, 28.5, 23.5, 34, 9.2, 4.6)
      ];
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5.0;
      hatShapes.forEach((fn) => { fn(ctx); ctx.stroke(); });
      ctx.fillStyle = "#FFFFFF";
      hatShapes.forEach((fn) => { fn(ctx); ctx.fill(); });
      // 帽褶
      ctx.strokeStyle = "#C9BDB0";
      ctx.lineWidth = 1.3;
      [36.5, 45.5, 54.5].forEach((x) => {
        ctx.beginPath();
        ctx.moveTo(x, 25.5);
        ctx.lineTo(x, 30.3);
        ctx.stroke();
      });

      // 3.8 表情节拍：说话张合 + 眨眼
      const blinkCycle = t % 3800;
      const blink = blinkCycle < 150 ? Math.sin((blinkCycle / 150) * Math.PI) : 0;
      const talkCycle = t % 3800;
      const gate = talkCycle < 2600 ? 1 : talkCycle < 2950 ? (2950 - talkCycle) / 350 : 0;
      const talk = gate * (0.22 + 0.78 * Math.abs(Math.sin(t / 115)) * (0.55 + 0.45 * Math.abs(Math.sin(t / 500))));
      const browUp = talk * 0.8;

      // 眉毛
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.moveTo(34.6, 46.8 - browUp);
      ctx.quadraticCurveTo(37, 45.9 - browUp, 39.8, 46.6 - browUp);
      ctx.moveTo(50.6, 46.6 - browUp);
      ctx.quadraticCurveTo(53.4, 45.9 - browUp, 55.8, 46.8 - browUp);
      ctx.stroke();

      // 眼睛（眨眼压成一条缝）
      const eyeRy = 2.9 * (1 - blink) + 0.3;
      ctx.fillStyle = INK;
      [37.3, 52.7].forEach((x) => {
        ellipsePath(ctx, x, 52.2, 2.5, eyeRy);
        ctx.fill();
        if (blink < 0.45) {
          ctx.fillStyle = "#FFFFFF";
          circlePath(ctx, x - 0.7, 51.2, 0.8);
          ctx.fill();
          ctx.fillStyle = INK;
        }
      });

      // 腮红（珊瑚）
      ctx.fillStyle = "rgba(255,141,126,0.62)";
      ellipsePath(ctx, 31.5, 58.4, 3.7, 2.0);
      ctx.fill();
      ellipsePath(ctx, 58.5, 58.4, 3.7, 2.0);
      ctx.fill();

      // 嘴角与张合嘴
      const mh = 0.8 + talk * 5.6;
      const mw = 8.2 - talk * 1.6;
      ctx.save();
      ellipsePath(ctx, 45, 61.2 + (mh - 0.8) * 0.08, mw / 2, mh / 2);
      ctx.fillStyle = "#242220";
      ctx.fill();
      if (mh > 2.4) {
        ellipsePath(ctx, 45, 61.2 + (mh - 0.8) * 0.08, mw / 2, mh / 2);
        ctx.clip();
        ctx.fillStyle = "#FF8D7E";
        ellipsePath(ctx, 45, 61.4 + mh * 0.52, (mw / 2) * 0.62, mh * 0.36);
        ctx.fill();
      }
      ctx.restore();

      ctx.restore(); // 头部下移结束
      ctx.restore();
      ctx.restore();
    }
  }
});

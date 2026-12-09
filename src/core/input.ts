/** نظام الإدخال: لوحة مفاتيح + فأرة */

export class Input {
  private keysDown = new Set<string>();
  private keysPressed = new Set<string>();
  private keysReleased = new Set<string>();

  /** موقع المؤشر بالبكسل */
  mouseX = 0;
  mouseY = 0;
  /** موقع المؤشر NDC (-1..1) */
  ndcX = 0;
  ndcY = 0;

  leftClicked = false;
  rightClicked = false;
  middleClicked = false;
  /** سحب الفأرة الأوسط (للتحريك) */
  middleDragDX = 0;
  middleDragDY = 0;
  wheelDelta = 0;

  private draggingMiddle = false;
  private lastMidX = 0;
  private lastMidY = 0;

  private canvas: HTMLElement;

  constructor(canvas: HTMLElement) {
    this.canvas = canvas;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keysDown.add(e.code);
      this.keysPressed.add(e.code);
      // منع التمرير بالأسهم والمسافة داخل اللعبة
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        if (document.activeElement === document.body || document.activeElement === canvas) {
          e.preventDefault();
        }
      }
    });
    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
      this.keysReleased.add(e.code);
    });
    window.addEventListener('blur', () => {
      this.keysDown.clear();
    });

    canvas.addEventListener('pointermove', (e) => this.updatePointer(e));
    canvas.addEventListener('pointerdown', (e) => {
      this.updatePointer(e);
      if (e.button === 0) this.leftClicked = true;
      if (e.button === 2) this.rightClicked = true;
      if (e.button === 1) {
        this.middleClicked = true;
        this.draggingMiddle = true;
        this.lastMidX = e.clientX;
        this.lastMidY = e.clientY;
        e.preventDefault();
      }
    });
    window.addEventListener('pointerup', (e) => {
      if (e.button === 1) this.draggingMiddle = false;
    });
    window.addEventListener('pointermove', (e) => {
      if (this.draggingMiddle) {
        this.middleDragDX += e.clientX - this.lastMidX;
        this.middleDragDY += e.clientY - this.lastMidY;
        this.lastMidX = e.clientX;
        this.lastMidY = e.clientY;
      }
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener(
      'wheel',
      (e) => {
        this.wheelDelta += e.deltaY;
        e.preventDefault();
      },
      { passive: false },
    );
  }

  private updatePointer(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseX = e.clientX - rect.left;
    this.mouseY = e.clientY - rect.top;
    this.ndcX = (this.mouseX / rect.width) * 2 - 1;
    this.ndcY = -(this.mouseY / rect.height) * 2 + 1;
  }

  isDown(code: string): boolean {
    return this.keysDown.has(code);
  }

  wasPressed(code: string): boolean {
    return this.keysPressed.has(code);
  }

  /** استدعاء في نهاية كل إطار */
  endFrame(): void {
    this.keysPressed.clear();
    this.keysReleased.clear();
    this.leftClicked = false;
    this.rightClicked = false;
    this.middleClicked = false;
    this.middleDragDX = 0;
    this.middleDragDY = 0;
    this.wheelDelta = 0;
  }

  /** حركة البطل من WASD/الأسهم — متجه في فضاء الأرض (x,z) */
  get moveVector(): { x: number; z: number } {
    let x = 0;
    let z = 0;
    if (this.isDown('KeyW') || this.isDown('ArrowUp')) z -= 1;
    if (this.isDown('KeyS') || this.isDown('ArrowDown')) z += 1;
    if (this.isDown('KeyA') || this.isDown('ArrowLeft')) x -= 1;
    if (this.isDown('KeyD') || this.isDown('ArrowRight')) x += 1;
    const len = Math.hypot(x, z);
    if (len > 0) return { x: x / len, z: z / len };
    return { x: 0, z: 0 };
  }
}

export class KeyboardController {
  constructor(target = window) {
    this.keys = new Set();
    this.onDown = (event) => {
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(event.key)) event.preventDefault();
      this.keys.add(event.key.toLowerCase());
    };
    this.onUp = (event) => this.keys.delete(event.key.toLowerCase());
    target.addEventListener("keydown", this.onDown);
    target.addEventListener("keyup", this.onUp);
    this.target = target;
  }

  read() {
    return {
      throttle: this.keys.has("w") ? 1 : this.keys.has("s") ? 0 : 0,
      aileron: axis(this.keys, "arrowright", "arrowleft", "d", "a"),
      elevator: axis(this.keys, "arrowup", "arrowdown", "w", "s"),
      rudder: axis(this.keys, "e", "q")
    };
  }

  dispose() {
    this.target.removeEventListener("keydown", this.onDown);
    this.target.removeEventListener("keyup", this.onUp);
    this.keys.clear();
  }
}

function axis(keys, positive1, negative1, positive2, negative2) {
  return Number(keys.has(positive1) || (positive2 && keys.has(positive2))) -
    Number(keys.has(negative1) || (negative2 && keys.has(negative2)));
}

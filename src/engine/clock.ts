// Only count visible idle intervals. A new page has its own monotonic time origin.
export class IdleClock {
  private since: number | null = null
  private elapsed = 0
  constructor(private now = () => performance.now()) {}
  read() {
    return this.elapsed + (this.since === null ? 0 : Math.max(0, this.now() - this.since))
  }
  pause() {
    this.elapsed = this.read()
    this.since = null
    return this.elapsed
  }
  resume(ms: number) {
    this.elapsed = ms
    this.since = this.now()
  }
}

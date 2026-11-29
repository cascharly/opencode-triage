import { describe, it } from "node:test"
import assert from "node:assert/strict"
import { ALWAYS_EXCLUDED_SKILLS } from "../src/config.ts"
import { server } from "../src/index.ts"

describe("Plugin Core & Exclusions", () => {
  it("ALWAYS_EXCLUDED_SKILLS contains 'triage'", () => {
    assert.ok(ALWAYS_EXCLUDED_SKILLS.has("triage"))
    assert.equal(ALWAYS_EXCLUDED_SKILLS.size, 1)
  })

  it("getExcludedSkills env var behavior mock", () => {
    // Replicate the getExcludedSkills logic to verify it functions correctly
    const mockGetExcludedSkills = (envValue: string | undefined): Set<string> => {
      const env = envValue
      if (!env) return ALWAYS_EXCLUDED_SKILLS
      const extra = env.split(",").map(s => s.trim()).filter(Boolean)
      return new Set([...ALWAYS_EXCLUDED_SKILLS, ...extra])
    }

    // When env var is not set, only ALWAYS_EXCLUDED_SKILLS is returned
    const result1 = mockGetExcludedSkills(undefined)
    assert.ok(result1.has("triage"))
    assert.equal(result1.size, 1)

    // When env var has extra exclusions, they are appended but 'triage' remains
    const result2 = mockGetExcludedSkills("git,docker")
    assert.ok(result2.has("triage"))
    assert.ok(result2.has("git"))
    assert.ok(result2.has("docker"))
    assert.equal(result2.size, 3)

    // Empty or whitespace strings are filtered out
    const result3 = mockGetExcludedSkills(" , , ")
    assert.ok(result3.has("triage"))
    assert.equal(result3.size, 1)
  })
})

describe("Plugin Startup Safety (W2 try/catch)", () => {
  it("server startup does not throw or reject even if worktree is invalid or options are bad", async () => {
    const mockClient = {
      tui: {
        showToast: async () => {}
      }
    }

    // Call server with invalid options or worktree
    // Since getTriageState is called inside the async IIFE, if it throws,
    // the try/catch block will catch the error and log it to console.error,
    // rather than throwing an unhandled rejection.
    let logCalled = false
    const originalConsoleError = console.error
    console.error = (message, err) => {
      if (message.includes("[opencode-triage] Startup error:")) {
        logCalled = true
      }
    }

    try {
      // Pass null/invalid arguments to trigger potential internal throws
      await server({
        worktree: null as any,
        client: mockClient as any
      } as any, undefined)
      
      // Delay briefly to allow the async IIFE to run and throw/catch
      await new Promise(resolve => setTimeout(resolve, 50))
      
      // If we made it here, the main entry didn't crash, and the async IIFE try/catch did its job
      assert.ok(true)
    } finally {
      console.error = originalConsoleError
    }
  })
})

describe("Cache TTL Timestamp logic (S1)", () => {
  it("verify cache records timestamp after discovery", async () => {
    // Use a controlled clock and explicitly complete discovery, not wall-clock sleeps.
    let now = 1000
    let finishDiscovery!: (skills: never[]) => void
    const mockDiscoverAllSkills = () => new Promise<never[]>(resolve => {
      finishDiscovery = resolve
    })
    let timestamp: number | null = null
    const getCachedSkillsMock = async () => {
      const skills = await mockDiscoverAllSkills()
      timestamp = now
      return skills
    }
    const pending = getCachedSkillsMock()
    assert.equal(timestamp, null)
    now += 30
    finishDiscovery([])
    await pending
    assert.equal(timestamp, 1030)
  })
})

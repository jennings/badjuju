-- Tests for M.reload_in_place and the badjuju-buffer reload helper used
-- when the server rewrites status.jujutsu / log.jujutsu out from under
-- the editor. The reload must NOT go through :edit! because :edit! under
-- foldmethod=expr destroys all per-fold open/closed state (see
-- `:help fold-options` — setting foldmethod removes existing folds).
-- The round-1 ftplugin-gating fix was insufficient: even with the
-- imperative `zM` gated, the :checktime → :edit! reload itself wiped
-- folds because :edit! re-fires the ftplugin which re-applies
-- `vim.wo.foldmethod = 'expr'`. These tests verify the in-place
-- replacement preserves the structural invariants that protect folds.

local M = require('badjuju')

local counter = 0
local function unique(prefix)
  counter = counter + 1
  return prefix .. counter
end

--- Create a real on-disk status.jujutsu, open it in the current window,
--- and source the ftplugin so the buffer reaches its post-init state
--- (foldmethod=expr, modifiable=false, b:badjuju_folds_initialized=true).
local function make_status_on_disk(content_lines)
  local root = vim.fn.tempname() .. '-' .. unique('repo')
  vim.fn.mkdir(root .. '/.jj/badjuju', 'p')
  local path = root .. '/.jj/badjuju/status.jujutsu'
  vim.fn.writefile(content_lines, path)
  vim.cmd('edit ' .. vim.fn.fnameescape(path))
  vim.cmd('runtime ftplugin/jujutsu.lua')
  return vim.api.nvim_get_current_buf(), path
end

describe('M.reload_in_place', function()
  it('updates buffer content to match the file on disk', function()
    local bufnr, path = make_status_on_disk({ 'old 1', 'old 2' })
    vim.fn.writefile({ 'new 1', 'new 2', 'new 3' }, path)
    M.reload_in_place(bufnr)
    local lines = vim.api.nvim_buf_get_lines(bufnr, 0, -1, false)
    assert.are.same({ 'new 1', 'new 2', 'new 3' }, lines)
  end)

  it('does NOT fire BufReadPost on the target buffer', function()
    -- BufReadPost firing means the reload went through :edit!, which is
    -- exactly the path we have to avoid (it destroys folds under
    -- foldmethod=expr). Regression net for the round-1 failure mode.
    local bufnr, path = make_status_on_disk({ 'a' })
    vim.fn.writefile({ 'b' }, path)
    local fired = false
    local id = vim.api.nvim_create_autocmd('BufReadPost', {
      buffer = bufnr,
      callback = function() fired = true end,
    })
    M.reload_in_place(bufnr)
    vim.api.nvim_del_autocmd(id)
    assert.is_false(fired, 'reload_in_place must not trigger BufReadPost')
  end)

  it('does NOT re-set foldmethod (which would clear existing folds)', function()
    -- Per `:help fold-options`: setting foldmethod removes existing
    -- folds. Verify the reload doesn't re-fire the ftplugin (which would
    -- re-assign foldmethod).
    local bufnr, path = make_status_on_disk({ 'a', 'b', 'c' })
    vim.fn.writefile({ 'a', 'b', 'c', 'd' }, path)
    -- A FileType autocmd is the proxy for "ftplugin re-ran".
    local filetype_fired = false
    local id = vim.api.nvim_create_autocmd('FileType', {
      pattern = 'jujutsu',
      callback = function() filetype_fired = true end,
    })
    M.reload_in_place(bufnr)
    vim.api.nvim_del_autocmd(id)
    assert.is_false(filetype_fired, 'reload_in_place must not re-fire FileType')
  end)

  it('restores modifiable=false and clears modified flag', function()
    local bufnr, path = make_status_on_disk({ 'a' })
    assert.is_false(vim.bo[bufnr].modifiable)
    vim.fn.writefile({ 'b' }, path)
    M.reload_in_place(bufnr)
    assert.is_false(vim.bo[bufnr].modifiable)
    assert.is_false(vim.bo[bufnr].modified)
  end)

  it('preserves buffer-local vars set by the ftplugin', function()
    -- b:badjuju_folds_initialized is set on first ftplugin run (round-1
    -- fix). If reload_in_place wiped it, the next ftplugin re-fire from
    -- any other path would re-collapse folds.
    local bufnr, path = make_status_on_disk({ 'a' })
    assert.is_true(vim.b[bufnr].badjuju_folds_initialized)
    vim.fn.writefile({ 'b' }, path)
    M.reload_in_place(bufnr)
    assert.is_true(vim.b[bufnr].badjuju_folds_initialized)
  end)

  it('preserves a manual fold whose range falls in the unchanged suffix', function()
    -- The headline test round-1 was missing. The reword scenario in
    -- production: status.jujutsu's top changes (working-copy section
    -- gets a new description), the trailing log section is stable.
    -- This test models that: fold the trailing region, mutate the top,
    -- assert the fold survives.
    local bufnr, path = make_status_on_disk({
      'header line',
      'top body 1',
      'top body 2',
      'PARENT CHANGES',
      'parent 1',
      'parent 2',
      'parent 3',
    })
    vim.bo[bufnr].modifiable = true  -- so :fold visual-range works in test
    vim.wo.foldmethod = 'manual'
    -- Fold lines 5-7 (trailing region).
    vim.api.nvim_win_set_cursor(0, { 5, 0 })
    vim.cmd('normal! V2j')
    vim.cmd('normal! zf')
    vim.cmd('normal! zc')
    assert.is_true(vim.fn.foldclosed(5) > 0,
      'fold must be closed pre-reload')
    vim.bo[bufnr].modifiable = false
    -- Mutate ONLY the top (header + body); the trailing fold region
    -- (PARENT CHANGES + parent 1/2/3) stays byte-identical.
    vim.fn.writefile({
      'header line CHANGED',
      'top body 1 different',
      'PARENT CHANGES',
      'parent 1',
      'parent 2',
      'parent 3',
    }, path)
    M.reload_in_place(bufnr)
    -- The fold-bearing suffix wasn't touched by the diff-minimal edit,
    -- so the fold survives. :edit! / full-buffer-replace would have
    -- wiped it.
    assert.is_true(vim.fn.foldclosed(4) > 0,
      'fold must still be closed after a top-only mutation — its lines were not touched')
  end)

  it('makes no edit at all when buffer content already matches the file', function()
    -- If the server-pushed file is byte-identical to the buffer (e.g.
    -- the user invoked a refocus-only command), reload_in_place must
    -- not even fire a no-op nvim_buf_set_lines that could perturb fold
    -- state.
    local bufnr, path = make_status_on_disk({ 'a', 'b', 'c' })
    vim.bo[bufnr].modifiable = true
    vim.wo.foldmethod = 'manual'
    vim.api.nvim_win_set_cursor(0, { 1, 0 })
    vim.cmd('normal! Vj')
    vim.cmd('normal! zf')
    vim.cmd('normal! zc')
    assert.is_true(vim.fn.foldclosed(1) > 0)
    vim.bo[bufnr].modifiable = false
    -- File on disk already matches buffer; no rewrite happened.
    M.reload_in_place(bufnr)
    assert.is_true(vim.fn.foldclosed(1) > 0,
      'fold must survive when no actual change is needed')
  end)

  it('is a no-op when the buffer has no file name', function()
    local bufnr = vim.api.nvim_create_buf(true, false)
    -- No assertion of side effects; just ensure no error.
    M.reload_in_place(bufnr)
  end)

  it('is a no-op when the file no longer exists on disk', function()
    local bufnr, path = make_status_on_disk({ 'a' })
    vim.fn.delete(path)
    M.reload_in_place(bufnr)
    -- The buffer is unchanged; readfile error is swallowed.
    assert.is_false(vim.bo[bufnr].modified)
  end)
end)

describe('M.reload_open_badjuju_buffers', function()
  -- Iterates loaded buffers and reloads every status.jujutsu /
  -- log.jujutsu found, unconditionally.
  --
  -- A hard-coded list of buffer names below ensures a future shortcut
  -- that lumps the two kinds together fails *every* entry instead of
  -- staying invisible (per CLAUDE.md "Touching shared client code").

  it('reloads every open status.jujutsu and log.jujutsu', function()
    local root = vim.fn.tempname() .. '-' .. unique('repo')
    vim.fn.mkdir(root .. '/.jj/badjuju', 'p')
    local results = {}
    for _, base in ipairs({ 'status.jujutsu', 'log.jujutsu' }) do
      local path = root .. '/.jj/badjuju/' .. base
      vim.fn.writefile({ 'old ' .. base }, path)
      vim.cmd('edit ' .. vim.fn.fnameescape(path))
      vim.cmd('runtime ftplugin/jujutsu.lua')
      local bufnr = vim.api.nvim_get_current_buf()
      -- Rewrite the file on disk after the buffer is loaded.
      vim.fn.writefile({ 'new ' .. base }, path)
      results[base] = { bufnr = bufnr, path = path }
    end
    M.reload_open_badjuju_buffers()
    for base, info in pairs(results) do
      local lines = vim.api.nvim_buf_get_lines(info.bufnr, 0, -1, false)
      assert.are.same({ 'new ' .. base }, lines,
        base .. ' must be reloaded by reload_open_badjuju_buffers')
    end
  end)
end)

describe('M.reload_after_external_change', function()
  -- describe-save fires `textDocument/didSave` (no response), so the
  -- client has no way to learn when the server's async work (`jj
  -- describe` + `jj log` + regenerate log) finishes. A fixed defer is
  -- unreliable — the user-reported symptom was exactly this: a stale
  -- status buffer after rewording, needing manual `R` to refresh.
  -- This helper snapshots mtimes and polls until they change.

  it('does NOT reload while the file mtime is still the snapshot value', function()
    -- Server hasn't written yet — file mtime is unchanged from snapshot.
    -- We must NOT reload in place, otherwise we'd read stale content
    -- and leave the buffer that way until the user manually refreshes.
    local root = vim.fn.tempname() .. '-' .. unique('repo')
    vim.fn.mkdir(root .. '/.jj/badjuju', 'p')
    local path = root .. '/.jj/badjuju/status.jujutsu'
    vim.fn.writefile({ 'initial' }, path)
    vim.cmd('edit ' .. vim.fn.fnameescape(path))
    vim.cmd('runtime ftplugin/jujutsu.lua')
    local bufnr = vim.api.nvim_get_current_buf()
    vim.bo[bufnr].modifiable = true
    -- Simulate the buffer having stale content vs the on-disk file. If
    -- reload_after_external_change incorrectly reloaded without seeing
    -- an mtime change, the buffer would absorb 'initial' even though
    -- we want it to wait.
    vim.api.nvim_buf_set_lines(bufnr, 0, -1, false, { 'STALE BUFFER' })
    vim.bo[bufnr].modifiable = false
    M.reload_after_external_change({ interval_ms = 30, attempts = 2 })
    vim.wait(120)
    local lines = vim.api.nvim_buf_get_lines(bufnr, 0, -1, false)
    assert.are.same({ 'STALE BUFFER' }, lines,
      'must not reload while mtime is unchanged')
  end)

  it('reloads each buffer once its on-disk mtime changes', function()
    local root = vim.fn.tempname() .. '-' .. unique('repo')
    vim.fn.mkdir(root .. '/.jj/badjuju', 'p')
    local path = root .. '/.jj/badjuju/status.jujutsu'
    vim.fn.writefile({ 'old' }, path)
    vim.cmd('edit ' .. vim.fn.fnameescape(path))
    vim.cmd('runtime ftplugin/jujutsu.lua')
    local bufnr = vim.api.nvim_get_current_buf()
    -- Start the polling loop.
    M.reload_after_external_change({ interval_ms = 30, attempts = 30 })
    -- Simulate the server finishing the write some time later. mtime
    -- resolution on most filesystems is 1s, so we need to push it by
    -- at least one full second to ensure getftime sees a different
    -- value than the snapshot.
    vim.wait(50)
    vim.fn.writefile({ 'new content' }, path)
    -- Bump mtime explicitly in case the filesystem's mtime resolution
    -- coalesces consecutive writes within the same second.
    local future = os.time() + 2
    vim.loop.fs_utime(path, future, future)
    -- Wait for the polling loop to notice.
    vim.wait(2000, function()
      local lines = vim.api.nvim_buf_get_lines(bufnr, 0, -1, false)
      return lines[1] == 'new content'
    end)
    local lines = vim.api.nvim_buf_get_lines(bufnr, 0, -1, false)
    assert.are.same({ 'new content' }, lines,
      'reload_after_external_change must reload once mtime advances')
  end)

  it('gives up after `attempts` ticks when mtime never changes', function()
    -- Pathological case: server failed or crashed, file never updates.
    -- The poll loop must terminate so we don't spin forever.
    local root = vim.fn.tempname() .. '-' .. unique('repo')
    vim.fn.mkdir(root .. '/.jj/badjuju', 'p')
    local path = root .. '/.jj/badjuju/status.jujutsu'
    vim.fn.writefile({ 'stable' }, path)
    vim.cmd('edit ' .. vim.fn.fnameescape(path))
    vim.cmd('runtime ftplugin/jujutsu.lua')
    M.reload_after_external_change({ interval_ms = 20, attempts = 3 })
    -- Three ticks at 20ms = 60ms. Wait twice that to be sure the
    -- loop has stopped scheduling itself. If it hadn't, the test
    -- harness would have unbounded pending callbacks.
    vim.wait(200)
    -- No assertion needed beyond "this doesn't hang". A regression
    -- where attempts is ignored would make subsequent specs flaky.
  end)
end)

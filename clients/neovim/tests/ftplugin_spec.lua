-- Verifies the ftplugin/jujutsu.lua per-buffer behavior. The ftplugin is
-- sourced manually after the buffer is named so the test doesn't depend on
-- `:filetype plugin on` or implicit autocmds.

local counter = 0
local function unique(prefix)
  counter = counter + 1
  return prefix .. counter
end

local function make_buffer(relative)
  -- Each call gets a fresh buffer with a unique parent directory so neovim
  -- doesn't refuse the rename with E95: buffer with this name already exists.
  local path = vim.fn.tempname() .. '-' .. unique('buf') .. '/' .. relative
  vim.cmd.enew()
  vim.api.nvim_buf_set_name(0, path)
  vim.bo.modifiable = true
  vim.bo.readonly = false
  vim.cmd('runtime ftplugin/jujutsu.lua')
end

describe('ftplugin/jujutsu.lua', function()
  it('sets commentstring on any jujutsu buffer', function()
    make_buffer('anything.jujutsu')
    assert.are.equal('JJ: %s', vim.bo.commentstring)
  end)

  it('makes status.jujutsu buffers read-only', function()
    make_buffer('.jj/badjuju/status.jujutsu')
    assert.is_false(vim.bo.modifiable)
    assert.is_true(vim.bo.readonly)
  end)

  it('makes diff.jujutsu buffers read-only', function()
    make_buffer('.jj/badjuju/diff.jujutsu')
    assert.is_false(vim.bo.modifiable)
    assert.is_true(vim.bo.readonly)
  end)

  it('leaves log.jujutsu buffers modifiable (REVSET header is editable)', function()
    make_buffer('.jj/badjuju/log.jujutsu')
    assert.is_true(vim.bo.modifiable)
    assert.is_false(vim.bo.readonly)
  end)

  it('leaves describe.jujutsu buffers modifiable', function()
    make_buffer('.jj/badjuju/describe.jujutsu')
    assert.is_true(vim.bo.modifiable)
  end)

  it('enables autoread on user-editable buffers (describe, log)', function()
    -- autoread is appropriate for buffers the user edits — they may want
    -- to see external changes after a manual jj invocation. For
    -- server-driven read-only buffers (status, diff, squash) autoread is
    -- harmful: a stray FocusGained / BufEnter can trigger :edit! which
    -- destroys folds under foldmethod=expr (see reload_in_place).
    make_buffer('.jj/badjuju/describe.jujutsu')
    assert.is_true(vim.bo.autoread, 'describe.jujutsu should have autoread')
    make_buffer('.jj/badjuju/log.jujutsu')
    assert.is_true(vim.bo.autoread, 'log.jujutsu should have autoread')
  end)

  it('does NOT enable autoread on server-driven read-only buffers', function()
    -- Iterate over the read-only buffer kinds so a future addition that
    -- forgets to opt out fails this single test.
    for _, relative in ipairs({
      '.jj/badjuju/status.jujutsu',
      '.jj/badjuju/diff.jujutsu',
      '.jj/badjuju/squash/abc.jujutsu',
    }) do
      -- Reset autoread to a known false state so leak from a previous
      -- iteration / Neovim global default doesn't mask a regression.
      vim.bo.autoread = false
      make_buffer(relative)
      assert.is_false(
        vim.bo.autoread,
        relative .. ' must NOT have autoread (would let FocusGained trigger :edit!)'
      )
    end
  end)

  it('sets LSP foldexpr on status.jujutsu', function()
    make_buffer('.jj/badjuju/status.jujutsu')
    assert.are.equal('expr', vim.wo.foldmethod)
    assert.are.equal('v:lua.vim.lsp.foldexpr()', vim.wo.foldexpr)
  end)

  it('sets custom foldtext on status.jujutsu', function()
    make_buffer('.jj/badjuju/status.jujutsu')
    assert.are.equal('v:lua._badjuju_foldtext()', vim.wo.foldtext)
    assert.are.equal('function', type(_G._badjuju_foldtext))
  end)

  -- Fold preservation across reloads. The ftplugin runs on every FileType
  -- jujutsu event, including buffer reloads triggered by `:checktime` /
  -- autoread after the server rewrites the file. Without gating, the
  -- ftplugin's imperative collapse (`foldlevel=0` then deferred `zM` + open
  -- top sections) would clobber whatever folds the user had opened. The
  -- buffer-local `badjuju_folds_initialized` flag must short-circuit the
  -- collapse on every subsequent run.

  -- Iterate over both buffer kinds that drive folds. A future shortcut that
  -- lumps them together fails *every* entry instead of staying invisible
  -- until a user reports it (per AGENTS.md "Touching shared client code").
  local FOLD_BUFFER_KINDS = {
    '.jj/badjuju/status.jujutsu',
    '.jj/badjuju/squash/abc123.jujutsu',
  }

  for _, relative in ipairs(FOLD_BUFFER_KINDS) do
    it('sets badjuju_folds_initialized on first ftplugin run for ' .. relative, function()
      make_buffer(relative)
      assert.is_true(vim.b.badjuju_folds_initialized)
    end)

    it('does NOT reset foldlevel on subsequent ftplugin runs for ' .. relative, function()
      make_buffer(relative)
      -- Simulate user opening folds after first load: raise foldlevel high.
      vim.wo.foldlevel = 99
      -- Simulate the FileType autocmd re-firing on buffer reload by
      -- re-sourcing the ftplugin against the same buffer.
      vim.cmd('runtime ftplugin/jujutsu.lua')
      assert.are.equal(99, vim.wo.foldlevel)
    end)
  end

end)

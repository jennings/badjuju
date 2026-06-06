vim.bo.commentstring = 'JJ: %s'

-- Generated buffers the server rewrites on every command must not be edited.
-- log.jujutsu is intentionally NOT included: its REVSET: header is editable
-- and re-runs the query on save.
local name = vim.api.nvim_buf_get_name(0)
if
  name:match('/%.jj/badjuju/status%.jujutsu$')
  or name:match('/%.jj/badjuju/diff%.jujutsu$')
  or name:match('/%.jj/badjuju/diff%-[a-z]+%-[^/]+%.jujutsu$')
  or name:match('/%.jj/badjuju/squash/[^/]+%.jujutsu$')
then
  vim.bo.modifiable = false
  vim.bo.readonly = true
end

-- Reflect on-disk changes for user-editable buffers (describe.jujutsu's
-- commit message editor, log.jujutsu's REVSET header). Read-only
-- server-driven buffers (status, diff, squash) are reloaded explicitly
-- via badjuju.reload_in_place — autoread is forced OFF for them because
-- Neovim's default is on, and an autoread-driven `:edit!` (e.g. from
-- FocusGained) would destroy folds under foldmethod=expr.
if
  name:match('/%.jj/badjuju/describe%.jujutsu$')
  or name:match('/%.jj/badjuju/log%.jujutsu$')
then
  vim.bo.autoread = true
elseif
  name:match('/%.jj/badjuju/status%.jujutsu$')
  or name:match('/%.jj/badjuju/diff%.jujutsu$')
  or name:match('/%.jj/badjuju/diff%-[a-z]+%-[^/]+%.jujutsu$')
  or name:match('/%.jj/badjuju/squash/[^/]+%.jujutsu$')
then
  vim.bo.autoread = false
end

-- After saving describe.jujutsu the server applies the description and
-- rewrites status.jujutsu / log.jujutsu on disk. The server's work is
-- async and `textDocument/didSave` has no response, so we don't know
-- when it finishes — `reload_after_external_change` snapshots mtimes
-- and polls until each file actually changes, then reloads in place
-- (NOT via :checktime, which would trigger :edit! and destroy folds).
if name:match('/%.jj/badjuju/describe%.jujutsu$') then
  vim.api.nvim_create_autocmd('BufWritePost', {
    buffer = 0,
    callback = function()
      pcall(require('badjuju').reload_after_external_change)
    end,
  })
end

-- Enable LSP-driven folding for status buffers and start fully folded.
--
-- The ftplugin re-fires on every reload that goes through :edit! (e.g.
-- an unrelated `:e %` from the user). Per `:help fold-options`, setting
-- `foldmethod` removes existing folds even when set to the same value
-- — so guard the assignments with an explicit inequality check. The
-- imperative collapse (`foldlevel = 0` + deferred `zM` + reopen top
-- sections) is gated behind `b:badjuju_folds_initialized` so it only
-- runs on the buffer's first setup; later reloads preserve whatever
-- folds the user has opened.
if name:match('/%.jj/badjuju/status%.jujutsu$') then
  if vim.wo.foldmethod ~= 'expr' then
    vim.wo.foldmethod = 'expr'
  end
  if vim.wo.foldexpr ~= 'v:lua.vim.lsp.foldexpr()' then
    vim.wo.foldexpr = 'v:lua.vim.lsp.foldexpr()'
  end
  -- Show only the first line of each fold with no line-count prefix.
  _G._badjuju_foldtext = function()
    return vim.api.nvim_buf_get_lines(0, vim.v.foldstart - 1, vim.v.foldstart, false)[1]
  end
  if vim.wo.foldtext ~= 'v:lua._badjuju_foldtext()' then
    vim.wo.foldtext = 'v:lua._badjuju_foldtext()'
  end
  if not vim.b.badjuju_folds_initialized then
    vim.b.badjuju_folds_initialized = true
    vim.wo.foldlevel = 0
    local buf = vim.api.nvim_get_current_buf()
    local win = vim.api.nvim_get_current_win()
    vim.defer_fn(function()
      if not vim.api.nvim_buf_is_valid(buf) or not vim.api.nvim_win_is_valid(win) then
        return
      end
      vim.api.nvim_win_call(win, function()
        pcall(vim.cmd, 'normal! zM')
        local lines = vim.api.nvim_buf_get_lines(buf, 0, -1, false)
        for i, line in ipairs(lines) do
          if line:match('^WORKING COPY CHANGES') or line:match('^PARENT CHANGES') then
            vim.api.nvim_win_set_cursor(win, {i, 0})
            pcall(vim.cmd, 'normal! zo')
          end
        end
        vim.api.nvim_win_set_cursor(win, {1, 0})
      end)
    end, 100)
  end
end

-- Enable LSP-driven folding for squash buffers; start fully folded.
-- Same gating rationale as status.jujutsu above — conditional sets so a
-- ftplugin re-fire doesn't destroy folds by re-applying foldmethod.
if name:match('/%.jj/badjuju/squash/[^/]+%.jujutsu$') then
  if vim.wo.foldmethod ~= 'expr' then
    vim.wo.foldmethod = 'expr'
  end
  if vim.wo.foldexpr ~= 'v:lua.vim.lsp.foldexpr()' then
    vim.wo.foldexpr = 'v:lua.vim.lsp.foldexpr()'
  end
  if _G._badjuju_foldtext == nil then
    _G._badjuju_foldtext = function()
      return vim.api.nvim_buf_get_lines(0, vim.v.foldstart - 1, vim.v.foldstart, false)[1]
    end
  end
  if vim.wo.foldtext ~= 'v:lua._badjuju_foldtext()' then
    vim.wo.foldtext = 'v:lua._badjuju_foldtext()'
  end
  if not vim.b.badjuju_folds_initialized then
    vim.b.badjuju_folds_initialized = true
    vim.wo.foldlevel = 0
    local win = vim.api.nvim_get_current_win()
    vim.defer_fn(function()
      if vim.api.nvim_win_is_valid(win) then
        vim.api.nvim_win_call(win, function()
          pcall(vim.cmd, 'normal! zM')
        end)
      end
    end, 100)
  end
end

require('badjuju.keymap').setup_for_buffer(0)

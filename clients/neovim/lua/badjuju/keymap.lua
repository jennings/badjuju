local M = {}

local function nmap(bufnr, key, rhs, desc)
  vim.keymap.set('n', key, rhs, {
    buffer = bufnr,
    silent = true,
    nowait = true,
    desc = desc,
  })
end

local function map_cmd(bufnr, key, ex_command, desc)
  nmap(bufnr, key, '<Cmd>' .. ex_command .. '<CR>', desc)
end

local STATUS_MAPS = {
  { 'R', 'JJRefresh',    'badjuju: refresh' },
  { 'n', 'JJNew',        'badjuju: new change' },
  { 'L', 'JJLog',        'badjuju: open log' },
  { 'f', 'JJFetch',      'badjuju: git fetch' },
  { 'p', 'JJPush',       'badjuju: git push' },
  { 'U', 'JJUndo',    'badjuju: undo' },
  { 'a', 'JJAbandon', 'badjuju: abandon revision' },
}

--- Build a `{cursor = {uri, line}}` argument the server can resolve to a
--- revision (or file) on the current jujutsu buffer. Read from the current
--- window's cursor.
---@return table
local function cursor_arg()
  -- uri_from_bufnr leaves scheme-bearing names (the virtual
  -- badjuju-diff:///change/<id> diff buffers) untouched; uri_from_fname would
  -- mangle them into a bogus file:// URI.
  local cursor_line = vim.api.nvim_win_get_cursor(0)[1] - 1 -- 0-indexed
  return { cursor = { uri = vim.uri_from_bufnr(0), line = cursor_line } }
end

--- Run a server command for the commit under the cursor, opening the result
--- in a horizontal split. The cursor position is shipped to the server which
--- resolves the revision; a server-side "no revision at cursor" error surfaces
--- through the normal LSP error path.
---@param server_command string  badjuju.* command name
local function run_at_cursor_split(server_command)
  require('badjuju').execute(server_command, { cursor_arg() }, { split = 'h' })
end

--- Prompt for a bookmark name (or `name@remote` for track) and invoke
--- badjuju.bookmark with the given sub-action. For create/move, the cursor
--- form is shipped so the server resolves the revision; other actions get an
--- empty rev (the server ignores it).
---@param sub_action 'create'|'move'|'delete'|'track'|'forget'
local function bookmark_chord(sub_action)
  local arg = cursor_arg()
  local prompt = sub_action == 'track' and 'Bookmark (e.g. main@origin): ' or 'Bookmark name: '
  vim.ui.input({ prompt = prompt }, function(bname)
    if not bname or bname == '' then return end
    local rev = (sub_action == 'create' or sub_action == 'move') and arg or ''
    require('badjuju').execute('badjuju.bookmark', { sub_action, bname, rev })
  end)
end

--- Install the five bookmark sub-action chord bindings under the given prefix.
--- `<prefix>c` = create, `m` = move, `d` = delete, `t` = track, `f` = forget.
---@param bufnr integer
---@param prefix string  'b' for the magit profile, 'bb' for vim
local function map_bookmark_chords(bufnr, prefix)
  nmap(bufnr, prefix .. 'c', function() bookmark_chord('create') end,
    'badjuju: create bookmark')
  nmap(bufnr, prefix .. 'm', function() bookmark_chord('move') end,
    'badjuju: move bookmark')
  nmap(bufnr, prefix .. 'd', function() bookmark_chord('delete') end,
    'badjuju: delete bookmark')
  nmap(bufnr, prefix .. 't', function() bookmark_chord('track') end,
    'badjuju: track bookmark')
  nmap(bufnr, prefix .. 'f', function() bookmark_chord('forget') end,
    'badjuju: forget bookmark')
end

--- Install the six rebase chord bindings under the given prefix.
--- Source chords: `<prefix>s` = --source, `<prefix>r` = --revisions, `<prefix>b` = --branch.
--- Dest chords: `<prefix>o` = --destination, `<prefix>A` = --insert-after, `<prefix>B` = --insert-before.
---@param bufnr integer
---@param prefix string  'r' for magit profile, 'rr' for vim profile
local function map_rebase_chords(bufnr, prefix)
  nmap(bufnr, prefix .. 's', function()
    require('badjuju').execute('badjuju.rebase.source', { 'source', cursor_arg() })
  end, 'badjuju: rebase --source from this commit')
  nmap(bufnr, prefix .. 'r', function()
    require('badjuju').execute('badjuju.rebase.source', { 'revisions', cursor_arg() })
  end, 'badjuju: rebase --revisions from this commit')
  nmap(bufnr, prefix .. 'b', function()
    require('badjuju').execute('badjuju.rebase.source', { 'branch', cursor_arg() })
  end, 'badjuju: rebase --branch from this commit')
  nmap(bufnr, prefix .. 'o', function()
    require('badjuju').execute('badjuju.rebase.commit', { 'onto', cursor_arg() })
  end, 'badjuju: rebase onto this commit')
  nmap(bufnr, prefix .. 'A', function()
    require('badjuju').execute('badjuju.rebase.commit', { 'after', cursor_arg() })
  end, 'badjuju: rebase --insert-after this commit')
  nmap(bufnr, prefix .. 'B', function()
    require('badjuju').execute('badjuju.rebase.commit', { 'before', cursor_arg() })
  end, 'badjuju: rebase --insert-before this commit')
end

--- Run a file-scoped status command. The cursor position is shipped to the
--- server, which resolves both the file and the revision from the same line
--- of status.jujutsu. A server-side "no file at cursor" error surfaces through
--- the normal LSP error path.
---@param server_command 'badjuju.unsquash'
local function run_file_scoped(server_command)
  require('badjuju').execute(server_command, { cursor_arg() })
end

--- Open the per-file history buffer (`badjuju.log.file`) for the file under
--- the cursor in a horizontal split. The cursor position is shipped so the
--- server resolves the file from the same line of status.jujutsu.
local function run_log_file()
  require('badjuju').execute('badjuju.log.file', { cursor_arg() }, { split = 'h' })
end

--- Run badjuju.squash with multi-parent disambiguation via vim.ui.select.
--- If the server returns RequiresParentSelection, shows a picker and retries
--- with badjuju.squash.into.
local function run_squash()
  require('badjuju').execute('badjuju.squash', { cursor_arg() }, {
    on_error = function(err)
      local data = type(err) == 'table' and err.data or nil
      if type(data) == 'table' and data.code == 'RequiresParentSelection' then
        local candidates = data.candidates or {}
        local labels = vim.tbl_map(function(c) return c.label end, candidates)
        vim.ui.select(labels, { prompt = 'Squash into: ' }, function(_, idx)
          if not idx then return end
          require('badjuju').execute('badjuju.squash.into', {
            { file = data.file, parentId = candidates[idx].id },
          })
        end)
      else
        vim.notify('badjuju: ' .. (err.message or vim.inspect(err)), vim.log.levels.ERROR)
      end
    end,
  })
end

--- Select source or destination for a commit-to-commit squash.
--- First call sets the source (pending state); second call sets the
--- destination and opens the squash window.
local function run_squash_commit()
  require('badjuju').execute('badjuju.squash.commit', { cursor_arg() })
end

--- Cancel any pending operation (squash or rebase).
local function run_cancel()
  require('badjuju').execute('badjuju.cancel', { cursor_arg() })
end

--- Toggle the hunk or file under the cursor between SELECTED and REMAINING.
local function run_squash_toggle()
  require('badjuju').execute('badjuju.squash.toggle', { cursor_arg() })
end

--- Move all changes into the SELECTED section.
local function run_squash_select_all()
  require('badjuju').execute('badjuju.squash.select_all', {})
end

--- Move all changes back to the REMAINING section.
local function run_squash_select_none()
  require('badjuju').execute('badjuju.squash.select_none', {})
end

local LOG_MAPS = {
  { 'R', 'JJRefresh', 'badjuju: refresh' },
  { 'a', 'JJAbandon', 'badjuju: abandon revision' },
}

--- Returns true when the line at the current cursor position is a
--- `JJ: <Label>:  <revset>` shortcut line from the log header.
local function cursor_on_log_shortcut()
  local row = vim.api.nvim_win_get_cursor(0)[1] - 1  -- 0-indexed
  local line = vim.api.nvim_buf_get_lines(0, row, row + 1, false)[1] or ''
  return line:match('^JJ: [^:]+:') ~= nil
end

--- Apply the revset shortcut under the cursor in a log.jujutsu buffer.
--- Ships the cursor position to the server; cursor is restored afterward.
local function apply_log_shortcut()
  local win = vim.api.nvim_get_current_win()
  local saved = vim.api.nvim_win_get_cursor(win) -- {row (1-based), col}

  require('badjuju').execute('badjuju.log', { cursor_arg() }, {
    after = function()
      if not vim.api.nvim_win_is_valid(win) then
        return
      end
      local buf = vim.api.nvim_win_get_buf(win)
      local line_count = vim.api.nvim_buf_line_count(buf)
      local row = math.min(saved[1], line_count)
      row = math.max(row, 1)
      local text = vim.api.nvim_buf_get_lines(buf, row - 1, row, false)[1] or ''
      local col = math.min(saved[2], #text)
      vim.api.nvim_win_set_cursor(win, { row, col })
    end,
  })
end

--- Context-dispatched RET handler.
--- On a `JJ: <Label>: <revset>` shortcut line in the log buffer: apply the
--- revset. Otherwise: invoke textDocument/definition at point (same as gd).
local function ret_dispatch()
  if cursor_on_log_shortcut() then
    apply_log_shortcut()
  else
    vim.lsp.buf.definition()
  end
end

--- Show a floating help popup listing active bindings for window_type.
--- Fetches entries from the server's badjuju.help command.
---@param window_type string  'status' | 'log' | 'diff'
local function show_help(window_type)
  require('badjuju').request('badjuju.help', { window_type }, function(entries)
      if type(entries) ~= 'table' or #entries == 0 then
        vim.notify('badjuju: no keymap entries for ' .. window_type, vim.log.levels.INFO)
        return
      end

      -- Build lines: "key   description"
      local max_key = 0
      for _, e in ipairs(entries) do
        if type(e.key) == 'string' and #e.key > max_key then
          max_key = #e.key
        end
      end
      local lines = { ' Bad Juju — ' .. window_type .. ' bindings', '' }
      for _, e in ipairs(entries) do
        if type(e.key) == 'string' and e.key ~= '' then
          local pad = string.rep(' ', max_key - #e.key + 3)
          lines[#lines + 1] = ' ' .. e.key .. pad .. (e.description or '')
        end
      end
      lines[#lines + 1] = ''

      local width = 0
      for _, l in ipairs(lines) do
        if #l > width then width = #l end
      end
      width = math.max(width, 30)

      local buf = vim.api.nvim_create_buf(false, true)
      vim.api.nvim_buf_set_lines(buf, 0, -1, false, lines)
      vim.bo[buf].modifiable = false

      local win_height = vim.api.nvim_list_uis()[1] and vim.api.nvim_list_uis()[1].height or 24
      local win_width  = vim.api.nvim_list_uis()[1] and vim.api.nvim_list_uis()[1].width  or 80
      local row = math.floor((win_height - #lines) / 2)
      local col = math.floor((win_width  - width)  / 2)

      local win = vim.api.nvim_open_win(buf, true, {
        relative = 'editor',
        row      = row,
        col      = col,
        width    = width,
        height   = #lines,
        style    = 'minimal',
        border   = 'rounded',
        title    = ' ? Help ',
        title_pos = 'center',
      })
      vim.wo[win].cursorline = false

      -- Close on q, Escape, or ?
      for _, key in ipairs({ 'q', '<Esc>', '?' }) do
        vim.keymap.set('n', key, function()
          if vim.api.nvim_win_is_valid(win) then
            vim.api.nvim_win_close(win, true)
          end
        end, { buffer = buf, silent = true, nowait = true })
      end
  end)
end

--- Install buffer-local keymaps for the given buffer if its name matches a
--- badjuju status.jujutsu or log.jujutsu path. No-op for any other buffer.
--- When keymapProfile is 'none', skips all hotkey registrations (users bind their own).
---@param bufnr integer?  defaults to current buffer (0)
function M.setup_for_buffer(bufnr)
  bufnr = bufnr or 0
  local profile = require('badjuju').config.keymap_profile
  if profile == 'none' then
    return
  end
  local name = vim.api.nvim_buf_get_name(bufnr)

  if name:match('/%.jj/badjuju/status%.jujutsu$') then
    if profile == 'vim' then
      nmap(bufnr, 'nn', '<Cmd>JJNew<CR>', 'badjuju: new change')
      nmap(bufnr, 'll', '<Cmd>JJLog<CR>', 'badjuju: open log')
      nmap(bufnr, 'ss', run_squash_commit, 'badjuju: select squash source or destination')
      nmap(bufnr, 'SS', run_squash, 'badjuju: squash file at cursor')
      nmap(bufnr, 'x', run_cancel, 'badjuju: cancel pending operation')
      nmap(bufnr, 'uu', function() run_file_scoped('badjuju.unsquash') end,
        'badjuju: unsquash file at cursor from parent into child')
      nmap(bufnr, 'ff', '<Cmd>JJFetch<CR>', 'badjuju: git fetch')
      nmap(bufnr, 'pp', '<Cmd>JJPush<CR>', 'badjuju: git push')
      nmap(bufnr, 'PP', '<Cmd>JJPush!<CR>', 'badjuju: git push --force-with-lease')
      nmap(bufnr, 'UU', '<Cmd>JJUndo<CR>', 'badjuju: undo')
      map_bookmark_chords(bufnr, 'bb')
      map_rebase_chords(bufnr, 'rr')
      nmap(bufnr, 'ee', function() run_at_cursor_split('badjuju.edit') end,
        'badjuju: edit commit at cursor (move @)')
      nmap(bufnr, 'dd', function() run_at_cursor_split('badjuju.describe') end,
        'badjuju: describe commit at cursor in a split')
      nmap(bufnr, 'd', function() run_at_cursor_split('badjuju.diff') end,
        'badjuju: show change diff at cursor (updates on amend)')
      nmap(bufnr, 'D', function() run_at_cursor_split('badjuju.diff.commit') end,
        'badjuju: show commit diff at cursor (pinned, immutable)')
      nmap(bufnr, '=', function() run_at_cursor_split('badjuju.diff') end,
        'badjuju: show change diff at cursor (alias for d)')
      nmap(bufnr, 'aa', '<Cmd>JJAbandon<CR>', 'badjuju: abandon revision')
      nmap(bufnr, 'lf', run_log_file, 'badjuju: log for file at cursor')
    else
      for _, m in ipairs(STATUS_MAPS) do
        map_cmd(bufnr, m[1], m[2], m[3])
      end
      nmap(bufnr, 'P', '<Cmd>JJPush!<CR>', 'badjuju: git push --force-with-lease')
      nmap(bufnr, 'e', function() run_at_cursor_split('badjuju.edit') end,
        'badjuju: edit commit at cursor (move @)')
      map_bookmark_chords(bufnr, 'b')
      map_rebase_chords(bufnr, 'r')
      nmap(bufnr, 'd', function() run_at_cursor_split('badjuju.diff') end,
        'badjuju: show change diff at cursor (updates on amend)')
      nmap(bufnr, 'D', function() run_at_cursor_split('badjuju.diff.commit') end,
        'badjuju: show commit diff at cursor (pinned, immutable)')
      nmap(bufnr, '=', function() run_at_cursor_split('badjuju.diff') end,
        'badjuju: show change diff at cursor (alias for d)')
      nmap(bufnr, 's', run_squash_commit, 'badjuju: select squash source or destination')
      nmap(bufnr, 'S', run_squash, 'badjuju: squash file at cursor')
      nmap(bufnr, 'x', run_cancel, 'badjuju: cancel pending operation')
      nmap(bufnr, 'u', function() run_file_scoped('badjuju.unsquash') end,
        'badjuju: unsquash file at cursor from parent into child')
      nmap(bufnr, 'lf', run_log_file, 'badjuju: log for file at cursor')
    end
    nmap(bufnr, 'cw', function() run_at_cursor_split('badjuju.describe') end,
      'badjuju: commit transient: reword commit at cursor')
    nmap(bufnr, 'cn', '<Cmd>JJNew<CR>', 'badjuju: commit transient: new child commit')
    nmap(bufnr, '<Tab>', 'za', 'badjuju: toggle fold at cursor')
    nmap(bufnr, 'q', '<Cmd>bdelete<CR>', 'badjuju: close buffer')
    nmap(bufnr, '?', function() show_help('status') end, 'badjuju: show help')
    -- Code actions intentionally unbound in the magit profile — use your
    -- editor's native binding (e.g. vim.lsp.buf.code_action). The vim profile
    -- keeps <leader>a for convenience.
    if profile == 'vim' then
      nmap(bufnr, '<leader>a', vim.lsp.buf.code_action, 'badjuju: code actions menu')
    end
    nmap(bufnr, 'gd', vim.lsp.buf.definition, 'badjuju: go to definition')
    nmap(bufnr, '<CR>', ret_dispatch, 'badjuju: apply revset shortcut or goto definition')
    nmap(bufnr, '<C-CR>', vim.lsp.buf.implementation, 'badjuju: visit working-copy file at cursor')
  elseif name:match('/%.jj/badjuju/log%.jujutsu$') then
    if profile == 'vim' then
      map_bookmark_chords(bufnr, 'bb')
      map_rebase_chords(bufnr, 'rr')
      nmap(bufnr, 'ee', function() run_at_cursor_split('badjuju.edit') end,
        'badjuju: edit commit at cursor (move @)')
      nmap(bufnr, 'dd', function() run_at_cursor_split('badjuju.describe') end,
        'badjuju: describe commit at cursor in a split')
      nmap(bufnr, 'd', function() run_at_cursor_split('badjuju.diff') end,
        'badjuju: show change diff at cursor (updates on amend)')
      nmap(bufnr, 'D', function() run_at_cursor_split('badjuju.diff.commit') end,
        'badjuju: show commit diff at cursor (pinned, immutable)')
      nmap(bufnr, '=', function() run_at_cursor_split('badjuju.diff') end,
        'badjuju: show change diff at cursor (alias for d)')
      nmap(bufnr, 'aa', '<Cmd>JJAbandon<CR>', 'badjuju: abandon revision')
      nmap(bufnr, 'UU', '<Cmd>JJUndo<CR>', 'badjuju: undo')
      nmap(bufnr, 'ss', run_squash_commit, 'badjuju: select squash source or destination')
      nmap(bufnr, 'x', run_cancel, 'badjuju: cancel pending operation')
      for _, m in ipairs(LOG_MAPS) do
        if m[1] ~= 'a' then map_cmd(bufnr, m[1], m[2], m[3]) end
      end
    else
      for _, m in ipairs(LOG_MAPS) do
        map_cmd(bufnr, m[1], m[2], m[3])
      end
      nmap(bufnr, 'U', '<Cmd>JJUndo<CR>', 'badjuju: undo')
      nmap(bufnr, 'e', function() run_at_cursor_split('badjuju.edit') end,
        'badjuju: edit commit at cursor (move @)')
      map_bookmark_chords(bufnr, 'b')
      map_rebase_chords(bufnr, 'r')
      nmap(bufnr, 'd', function() run_at_cursor_split('badjuju.diff') end,
        'badjuju: show change diff at cursor (updates on amend)')
      nmap(bufnr, 'D', function() run_at_cursor_split('badjuju.diff.commit') end,
        'badjuju: show commit diff at cursor (pinned, immutable)')
      nmap(bufnr, '=', function() run_at_cursor_split('badjuju.diff') end,
        'badjuju: show change diff at cursor (alias for d)')
      nmap(bufnr, 's', run_squash_commit, 'badjuju: select squash source or destination')
      nmap(bufnr, 'x', run_cancel, 'badjuju: cancel pending operation')
    end
    nmap(bufnr, 'cw', function() run_at_cursor_split('badjuju.describe') end,
      'badjuju: commit transient: reword commit at cursor')
    nmap(bufnr, 'cn', '<Cmd>JJNew<CR>', 'badjuju: commit transient: new child commit')
    nmap(bufnr, '<CR>', ret_dispatch, 'badjuju: apply revset shortcut or goto definition')
    nmap(bufnr, '<C-CR>', vim.lsp.buf.implementation, 'badjuju: visit working-copy file at cursor')
    nmap(bufnr, 'q', '<Cmd>bdelete<CR>', 'badjuju: close buffer')
    nmap(bufnr, '?', function() show_help('log') end, 'badjuju: show help')
    -- Code actions intentionally unbound in the magit profile — use your
    -- editor's native binding (e.g. vim.lsp.buf.code_action). The vim profile
    -- keeps <leader>a for convenience.
    if profile == 'vim' then
      nmap(bufnr, '<leader>a', vim.lsp.buf.code_action, 'badjuju: code actions menu')
    end
    nmap(bufnr, 'gd', vim.lsp.buf.definition, 'badjuju: go to definition')
  elseif name:match('/%.jj/badjuju/diff%.jujutsu$')
      or name:match('/%.jj/badjuju/diff%-[a-z]+%-[^/]+%.jujutsu$')
      or name:match('^badjuju%-diff:') then
    nmap(bufnr, 'R', '<Cmd>JJRefresh<CR>', 'badjuju: refresh')
    nmap(bufnr, 'q', '<Cmd>bdelete<CR>', 'badjuju: close buffer')
    nmap(bufnr, '?', function() show_help('diff') end, 'badjuju: show help')
    if profile == 'vim' then
      nmap(bufnr, 'dd', function() run_at_cursor_split('badjuju.describe') end,
        'badjuju: describe this diff\'s commit in a split')
    end
    nmap(bufnr, 'cw', function() run_at_cursor_split('badjuju.describe') end,
      'badjuju: commit transient: reword this diff\'s commit')
    nmap(bufnr, 'gd', vim.lsp.buf.definition, 'badjuju: go to definition')
    nmap(bufnr, '<CR>', ret_dispatch, 'badjuju: apply revset shortcut or goto definition')
    nmap(bufnr, '<C-CR>', vim.lsp.buf.implementation, 'badjuju: visit working-copy file at cursor')
  elseif name:match('/%.jj/badjuju/squash/[^/]+%.jujutsu$') then
    nmap(bufnr, 's', run_squash_toggle, 'badjuju: toggle hunk or file in squash window')
    nmap(bufnr, 'e', function() run_at_cursor_split('badjuju.squash.edit_hunk') end,
      'badjuju: edit hunk before squashing')
    nmap(bufnr, 'a', run_squash_select_all, 'badjuju: select all changes')
    nmap(bufnr, 'A', run_squash_select_none, 'badjuju: deselect all changes')
    nmap(bufnr, 'u', '<Cmd>JJUndo<CR>', 'badjuju: undo')
    nmap(bufnr, '<Tab>', 'za', 'badjuju: toggle fold at cursor')
    nmap(bufnr, 'q', '<Cmd>bdelete<CR>', 'badjuju: close squash buffer')
    nmap(bufnr, '?', function() show_help('squash') end, 'badjuju: show help')
    nmap(bufnr, 'gd', vim.lsp.buf.definition, 'badjuju: go to definition')
  elseif name:match('/%.jj/badjuju/describe%.jujutsu$') then
    nmap(bufnr, '?', function() show_help('describe') end, 'badjuju: show help')
    nmap(bufnr, '<C-c><C-c>', '<Cmd>write | quit<CR>', 'badjuju: finalize commit (save and close)')
    nmap(bufnr, '<C-c><C-k>', '<Cmd>quit!<CR>', 'badjuju: abort (close without saving)')
    vim.keymap.set('i', '<C-c>', '<Esc><Cmd>write | quit<CR>', {
      buffer = bufnr,
      silent = true,
      nowait = true,
      desc = 'badjuju: finalize commit (save and close)',
    })
  end
end

return M

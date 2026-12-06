local keymap = require('badjuju.keymap')

local counter = 0
local function unique_path(relative)
  counter = counter + 1
  return vim.fn.tempname() .. '-keymap' .. counter .. '/' .. relative
end

local function open_named(relative)
  vim.cmd.enew()
  vim.api.nvim_buf_set_name(0, unique_path(relative))
  keymap.setup_for_buffer(0)
  return vim.api.nvim_get_current_buf()
end

local function has_buffer_map(bufnr, key)
  for _, m in ipairs(vim.api.nvim_buf_get_keymap(bufnr, 'n')) do
    if m.lhs == key then
      return true, m
    end
  end
  return false, nil
end

describe('keymap.setup_for_buffer', function()
  it('installs status.jujutsu maps including R/n/L/d/q/u/= and a', function()
    local buf = open_named('.jj/badjuju/status.jujutsu')
    for _, key in ipairs({ 'R', 'n', 'L', 'd', 'q', 'u', '=', 'a' }) do
      local found = has_buffer_map(buf, key)
      assert.is_true(found, 'expected status.jujutsu map for ' .. key)
    end
  end)

  it('does NOT install g on status.jujutsu (would shadow gra code-action sequence)', function()
    local buf = open_named('.jj/badjuju/status.jujutsu')
    local found = has_buffer_map(buf, 'g')
    assert.is_false(found, 'status.jujutsu should not bind g')
  end)

  it('installs log.jujutsu maps for refresh, abandon, describe, diff, and undo', function()
    local buf = open_named('.jj/badjuju/log.jujutsu')
    for _, key in ipairs({ 'R', 'a', 'd', 'D', 'U' }) do
      local found = has_buffer_map(buf, key)
      assert.is_true(found, 'expected log.jujutsu map for ' .. key)
    end
  end)

  it('does NOT install g on log.jujutsu (would shadow gra code-action sequence)', function()
    local buf = open_named('.jj/badjuju/log.jujutsu')
    local found = has_buffer_map(buf, 'g')
    assert.is_false(found, 'log.jujutsu should not bind g')
  end)

  it('installs D for diff on status.jujutsu', function()
    local buf = open_named('.jj/badjuju/status.jujutsu')
    local found = has_buffer_map(buf, 'D')
    assert.is_true(found, 'expected status.jujutsu map for D')
  end)

  it('installs diff.jujutsu maps for refresh and close', function()
    local buf = open_named('.jj/badjuju/diff.jujutsu')
    for _, key in ipairs({ 'R', 'q' }) do
      local found = has_buffer_map(buf, key)
      assert.is_true(found, 'expected diff.jujutsu map for ' .. key)
    end
  end)

  it('does NOT install g or r on diff.jujutsu (would shadow gra code-action sequence)', function()
    local buf = open_named('.jj/badjuju/diff.jujutsu')
    for _, key in ipairs({ 'g', 'r' }) do
      local found = has_buffer_map(buf, key)
      assert.is_false(found, 'diff.jujutsu should not bind ' .. key)
    end
  end)

  it('does NOT install commit-action maps on diff.jujutsu', function()
    local buf = open_named('.jj/badjuju/diff.jujutsu')
    for _, key in ipairs({ 'n', 'L', 'd', 'D', 'a', '=', 'u', 's', 'U' }) do
      local found = has_buffer_map(buf, key)
      assert.is_false(found, 'diff.jujutsu should not bind ' .. key)
    end
  end)

  it('installs <CR> on log.jujutsu for revset shortcut application', function()
    local buf = open_named('.jj/badjuju/log.jujutsu')
    local found = has_buffer_map(buf, '<CR>')
    assert.is_true(found, 'expected log.jujutsu map for <CR>')
  end)

  it('installs <CR> on status.jujutsu for ret_dispatch', function()
    local buf = open_named('.jj/badjuju/status.jujutsu')
    local found = has_buffer_map(buf, '<CR>')
    assert.is_true(found, 'expected status.jujutsu map for <CR>')
  end)

  it('does NOT install status-only maps on log.jujutsu', function()
    local buf = open_named('.jj/badjuju/log.jujutsu')
    for _, key in ipairs({ 'n', 'L', 'u' }) do
      local found = has_buffer_map(buf, key)
      assert.is_false(found, 'log.jujutsu should not bind ' .. key)
    end
  end)

  it('installs = on log.jujutsu as diff alias', function()
    local buf = open_named('.jj/badjuju/log.jujutsu')
    local found = has_buffer_map(buf, '=')
    assert.is_true(found, 'expected log.jujutsu map for = (diff alias)')
  end)

  it('q on log.jujutsu maps to bdelete (closes buffer, not editor)', function()
    local buf = open_named('.jj/badjuju/log.jujutsu')
    local found, m = has_buffer_map(buf, 'q')
    assert.is_true(found, 'expected log.jujutsu map for q')
    assert.is_truthy(
      m.rhs and m.rhs:lower():match('bdelete'),
      'q should invoke bdelete on log, got rhs=' .. tostring(m.rhs)
    )
  end)

  it('does NOT bind A on status.jujutsu (magit profile) — defer to editor native', function()
    local buf = open_named('.jj/badjuju/status.jujutsu')
    assert.is_false(has_buffer_map(buf, 'A'), 'A should not be bound by badjuju on status.jujutsu')
  end)

  it('binds bookmark chord bc/bm/bd/bt/bf on status.jujutsu (magit)', function()
    local buf = open_named('.jj/badjuju/status.jujutsu')
    for _, chord in ipairs({ 'bc', 'bm', 'bd', 'bt', 'bf' }) do
      assert.is_true(has_buffer_map(buf, chord),
        'expected status.jujutsu map for bookmark chord ' .. chord)
    end
  end)

  it('binds lf chord on status.jujutsu for badjuju.log.file', function()
    local buf = open_named('.jj/badjuju/status.jujutsu')
    assert.is_true(has_buffer_map(buf, 'lf'),
      'expected status.jujutsu map for lf chord (log file at cursor)')
  end)

  it('binds rebase chord rs/rr/rb/ro/rA/rB on status.jujutsu (magit)', function()
    local buf = open_named('.jj/badjuju/status.jujutsu')
    for _, chord in ipairs({ 'rs', 'rr', 'rb', 'ro', 'rA', 'rB' }) do
      assert.is_true(has_buffer_map(buf, chord),
        'expected status.jujutsu map for rebase chord ' .. chord)
    end
  end)

  it('binds x on status.jujutsu for cancel pending operation', function()
    local buf = open_named('.jj/badjuju/status.jujutsu')
    assert.is_true(has_buffer_map(buf, 'x'),
      'expected status.jujutsu map for x (cancel pending operation)')
  end)

  it('binds bookmark chord bc/bm/bd/bt/bf on log.jujutsu (magit)', function()
    local buf = open_named('.jj/badjuju/log.jujutsu')
    for _, chord in ipairs({ 'bc', 'bm', 'bd', 'bt', 'bf' }) do
      assert.is_true(has_buffer_map(buf, chord),
        'expected log.jujutsu map for bookmark chord ' .. chord)
    end
  end)

  it('binds rebase chord rs/rr/rb/ro/rA/rB on log.jujutsu (magit)', function()
    local buf = open_named('.jj/badjuju/log.jujutsu')
    for _, chord in ipairs({ 'rs', 'rr', 'rb', 'ro', 'rA', 'rB' }) do
      assert.is_true(has_buffer_map(buf, chord),
        'expected log.jujutsu map for rebase chord ' .. chord)
    end
  end)

  it('binds x on log.jujutsu for cancel pending operation', function()
    local buf = open_named('.jj/badjuju/log.jujutsu')
    assert.is_true(has_buffer_map(buf, 'x'),
      'expected log.jujutsu map for x (cancel pending operation)')
  end)

  it('does NOT bind A on log.jujutsu (magit profile) — defer to editor native', function()
    local buf = open_named('.jj/badjuju/log.jujutsu')
    assert.is_false(has_buffer_map(buf, 'A'), 'A should not be bound by badjuju on log.jujutsu')
  end)

  it('q on status.jujutsu maps to bdelete (closes buffer, not editor)', function()
    local buf = open_named('.jj/badjuju/status.jujutsu')
    local found, m = has_buffer_map(buf, 'q')
    assert.is_true(found, 'expected status.jujutsu map for q')
    assert.is_truthy(
      m.rhs and m.rhs:lower():match('bdelete'),
      'q should invoke bdelete, got rhs=' .. tostring(m.rhs)
    )
    assert.is_falsy(
      m.rhs and m.rhs:lower():match('<cmd>quit'),
      'q must not invoke quit (would exit editor when last window)'
    )
  end)

  it('q on diff.jujutsu maps to bdelete', function()
    local buf = open_named('.jj/badjuju/diff.jujutsu')
    local found, m = has_buffer_map(buf, 'q')
    assert.is_true(found, 'expected diff.jujutsu map for q')
    assert.is_truthy(m.rhs and m.rhs:lower():match('bdelete'), 'q should invoke bdelete on diff')
  end)

  it('q on diff-change-<id>.jujutsu maps to bdelete', function()
    local buf = open_named('.jj/badjuju/diff-change-abcdef.jujutsu')
    local found, m = has_buffer_map(buf, 'q')
    assert.is_true(found, 'expected diff-change-*.jujutsu map for q')
    assert.is_truthy(m.rhs and m.rhs:lower():match('bdelete'), 'q should invoke bdelete on change diff')
  end)

  it('q on squash window maps to bdelete', function()
    local buf = open_named('.jj/badjuju/squash/foo-bar.jujutsu')
    local found, m = has_buffer_map(buf, 'q')
    assert.is_true(found, 'expected squash window map for q')
    assert.is_truthy(m.rhs and m.rhs:lower():match('bdelete'), 'q should invoke bdelete on squash')
  end)

  it('<Tab> on squash window maps to za (fold toggle)', function()
    local buf = open_named('.jj/badjuju/squash/foo-bar.jujutsu')
    local found, m = has_buffer_map(buf, '<Tab>')
    assert.is_true(found, 'expected squash window map for <Tab>')
    assert.are.equal('za', m.rhs, '<Tab> should invoke za (toggle fold)')
  end)

  it('e on squash window is bound (shadows vim word-end motion)', function()
    local buf = open_named('.jj/badjuju/squash/foo-bar.jujutsu')
    local found = has_buffer_map(buf, 'e')
    assert.is_true(found, 'expected squash window map for e (edit hunk)')
  end)

  it('installs gd → vim.lsp.buf.definition on status.jujutsu', function()
    local buf = open_named('.jj/badjuju/status.jujutsu')
    local found, m = has_buffer_map(buf, 'gd')
    assert.is_true(found, 'expected status.jujutsu map for gd')
    assert.are.equal(vim.lsp.buf.definition, m.callback, 'gd should invoke vim.lsp.buf.definition')
  end)

  it('installs gd → vim.lsp.buf.definition on log.jujutsu', function()
    local buf = open_named('.jj/badjuju/log.jujutsu')
    local found, m = has_buffer_map(buf, 'gd')
    assert.is_true(found, 'expected log.jujutsu map for gd')
    assert.are.equal(vim.lsp.buf.definition, m.callback, 'gd should invoke vim.lsp.buf.definition')
  end)

  it('installs gd → vim.lsp.buf.definition on diff.jujutsu', function()
    local buf = open_named('.jj/badjuju/diff.jujutsu')
    local found, m = has_buffer_map(buf, 'gd')
    assert.is_true(found, 'expected diff.jujutsu map for gd')
    assert.are.equal(vim.lsp.buf.definition, m.callback, 'gd should invoke vim.lsp.buf.definition')
  end)

  it('installs gd → vim.lsp.buf.definition on diff-change-<id>.jujutsu', function()
    local buf = open_named('.jj/badjuju/diff-change-abcdef.jujutsu')
    local found, m = has_buffer_map(buf, 'gd')
    assert.is_true(found, 'expected diff-change-*.jujutsu map for gd')
    assert.are.equal(vim.lsp.buf.definition, m.callback, 'gd should invoke vim.lsp.buf.definition')
  end)

  it('installs gd → vim.lsp.buf.definition on squash window', function()
    local buf = open_named('.jj/badjuju/squash/foo-bar.jujutsu')
    local found, m = has_buffer_map(buf, 'gd')
    assert.is_true(found, 'expected squash window map for gd')
    assert.are.equal(vim.lsp.buf.definition, m.callback, 'gd should invoke vim.lsp.buf.definition')
  end)

  it('installs <C-CR> → vim.lsp.buf.implementation on status, log, and diff buffers', function()
    for _, relative in ipairs({
      '.jj/badjuju/status.jujutsu',
      '.jj/badjuju/log.jujutsu',
      '.jj/badjuju/diff.jujutsu',
      '.jj/badjuju/diff-change-abcdef.jujutsu',
    }) do
      local buf = open_named(relative)
      local found, m = has_buffer_map(buf, '<C-CR>')
      assert.is_true(found, 'expected <C-CR> map on ' .. relative)
      assert.are.equal(vim.lsp.buf.implementation, m.callback,
        '<C-CR> should invoke vim.lsp.buf.implementation on ' .. relative)
    end
  end)

  it('does NOT install gd on describe.jujutsu', function()
    local buf = open_named('.jj/badjuju/describe.jujutsu')
    local found = has_buffer_map(buf, 'gd')
    assert.is_false(found, 'describe.jujutsu should not bind gd (no navigation context)')
  end)

  it('does nothing for unrelated jujutsu buffers', function()
    local buf = open_named('describe.jujutsu')
    for _, key in ipairs({ 'R', 'r', 'n', 'L', 'd', 'q', 'u', '=', 'a' }) do
      local found = has_buffer_map(buf, key)
      assert.is_false(found, 'unrelated buffer should not bind ' .. key)
    end
  end)
end)

describe('diff buffer describe binding', function()
  local badjuju = require('badjuju')

  local function with_profile(profile, fn)
    local original = badjuju.config.keymap_profile
    badjuju.config.keymap_profile = profile
    local ok, err = pcall(fn)
    badjuju.config.keymap_profile = original
    assert(ok, err)
  end

  local function open_virtual_diff(name, lines)
    vim.cmd.enew()
    vim.api.nvim_buf_set_name(0, name)
    vim.api.nvim_buf_set_lines(0, 0, -1, false, lines or { 'CHANGE_ID: abc', '', 'DESCRIPTION:' })
    keymap.setup_for_buffer(0)
    return vim.api.nvim_get_current_buf()
  end

  local function describe_callback(bufnr, key)
    for _, m in ipairs(vim.api.nvim_buf_get_keymap(bufnr, 'n')) do
      if m.lhs == key and m.callback then
        return m.callback
      end
    end
    return nil
  end

  local function run_and_capture(bufnr, key, row)
    vim.api.nvim_win_set_cursor(0, { row, 0 })
    local captured = {}
    local original = badjuju.execute
    badjuju.execute = function(command, args, opts)
      captured[#captured + 1] = { command = command, args = args, opts = opts }
    end
    local cb = describe_callback(bufnr, key)
    assert.is_not_nil(cb, 'expected callback for ' .. key)
    local ok, err = pcall(cb)
    badjuju.execute = original
    assert(ok, err)
    return captured
  end

  it('magit profile binds cw (not dd) on diff buffers', function()
    with_profile('magit', function()
      for _, relative in ipairs({
        '.jj/badjuju/diff.jujutsu',
        '.jj/badjuju/diff-change-abcdef.jujutsu',
        '.jj/badjuju/diff-commit-abcdef.jujutsu',
      }) do
        local buf = open_named(relative)
        assert.is_true(has_buffer_map(buf, 'cw'), 'expected cw on ' .. relative)
        assert.is_false(has_buffer_map(buf, 'dd'), 'magit profile must not bind dd on ' .. relative)
      end
    end)
  end)

  it('vim profile binds dd and cw on diff buffers', function()
    with_profile('vim', function()
      for _, relative in ipairs({
        '.jj/badjuju/diff.jujutsu',
        '.jj/badjuju/diff-change-abcdef.jujutsu',
        '.jj/badjuju/diff-commit-abcdef.jujutsu',
      }) do
        local buf = open_named(relative)
        assert.is_true(has_buffer_map(buf, 'dd'), 'expected dd on ' .. relative)
        assert.is_true(has_buffer_map(buf, 'cw'), 'expected cw on ' .. relative)
      end
    end)
  end)

  it('vim profile does not bind a bare d on diff buffers (dd needs no prefix conflict)', function()
    with_profile('vim', function()
      local buf = open_named('.jj/badjuju/diff-change-abcdef.jujutsu')
      assert.is_false(has_buffer_map(buf, 'd'), 'diff buffers must not bind a single d')
    end)
  end)

  it('none profile binds nothing on diff buffers', function()
    with_profile('none', function()
      local buf = open_named('.jj/badjuju/diff-change-abcdef.jujutsu')
      assert.is_false(has_buffer_map(buf, 'cw'))
      assert.is_false(has_buffer_map(buf, 'dd'))
    end)
  end)

  for _, case in ipairs({
    { form = 'badjuju-diff:///change/', profile = 'magit', key = 'cw' },
    { form = 'badjuju-diff:///change/', profile = 'vim', key = 'dd' },
    { form = 'badjuju-diff:///change/', profile = 'vim', key = 'cw' },
    { form = 'badjuju-diff:///commit/', profile = 'magit', key = 'cw' },
  }) do
    it(
      case.profile .. ' ' .. case.key .. ' on ' .. case.form
        .. '<id> sends the virtual URI (not file://) to badjuju.describe',
      function()
        with_profile(case.profile, function()
          -- Unique id per run: buffer names must not collide across cases.
          counter = counter + 1
          local name = case.form .. 'abcdef' .. counter
          local buf = open_virtual_diff(name, {
            'CHANGE_ID: abcdef',
            '',
            'DESCRIPTION:',
            '',
            '    hello',
            '',
            'DIFF:',
          })
          local captured = run_and_capture(buf, case.key, 5)

          assert.are.equal(1, #captured, 'expected exactly one execute call')
          assert.are.equal('badjuju.describe', captured[1].command)
          assert.are.equal('h', captured[1].opts.split)
          local arg = captured[1].args[1]
          assert.are.equal(name, arg.cursor.uri,
            'cursor uri must be the virtual diff URI, got ' .. tostring(arg.cursor.uri))
          assert.are.equal(4, arg.cursor.line, 'cursor line is 0-indexed (row 5 -> 4)')
        end)
      end
    )
  end

  it('physical diff buffers still send a file:// cursor URI', function()
    with_profile('magit', function()
      vim.cmd.enew()
      local path = unique_path('.jj/badjuju/diff-change-abcdef.jujutsu')
      vim.api.nvim_buf_set_name(0, path)
      keymap.setup_for_buffer(0)
      local captured = run_and_capture(vim.api.nvim_get_current_buf(), 'cw', 1)
      assert.are.equal(vim.uri_from_fname(path), captured[1].args[1].cursor.uri)
    end)
  end)
end)

describe('revision-scoped hotkeys send cursor-form', function()
  local badjuju = require('badjuju')

  local function capture_execute()
    local captured = {}
    local original = badjuju.execute
    badjuju.execute = function(command, args, opts)
      captured[#captured + 1] = {
        command = command,
        args = args,
        opts = opts,
      }
    end
    return captured, function()
      badjuju.execute = original
    end
  end

  local function setup_buffer(relative, content)
    vim.cmd.enew()
    vim.api.nvim_buf_set_name(0, unique_path(relative))
    vim.api.nvim_buf_set_lines(0, 0, -1, false, content)
    require('badjuju.keymap').setup_for_buffer(0)
    return vim.api.nvim_get_current_buf()
  end

  local function find_callback(bufnr, key)
    for _, m in ipairs(vim.api.nvim_buf_get_keymap(bufnr, 'n')) do
      if m.lhs == key and m.callback then
        return m.callback
      end
    end
    return nil
  end

  for _, case in ipairs({
    { key = 'e', server_command = 'badjuju.edit' },
    { key = 'd', server_command = 'badjuju.diff' },
    { key = 'D', server_command = 'badjuju.diff.commit' },
  }) do
    it(
      'log.jujutsu ' .. case.key .. ' sends cursor-form for ' .. case.server_command,
      function()
        local captured, restore = capture_execute()
        local buf = setup_buffer('.jj/badjuju/log.jujutsu', {
          'REVSET: @',
          '',
          'OUTPUT:',
          '',
          '@  qpvuntsm 1234abcd',
          '│  description',
        })
        -- Cursor on the @ commit header (line 5, 1-indexed).
        vim.api.nvim_win_set_cursor(0, { 5, 0 })

        local cb = find_callback(buf, case.key)
        assert.is_not_nil(cb, 'expected callback for ' .. case.key)
        cb()
        restore()

        assert.are.equal(1, #captured, 'expected exactly one execute call')
        assert.are.equal(case.server_command, captured[1].command)
        assert.are.equal(1, #captured[1].args, 'expected one argument')
        local arg = captured[1].args[1]
        assert.is_table(arg.cursor, 'arg.cursor should be a table')
        assert.are.equal(4, arg.cursor.line, 'cursor line is 0-indexed (row 5 -> 4)')
        assert.is_truthy(
          arg.cursor.uri:match('/log%.jujutsu$'),
          'cursor uri should end in /log.jujutsu, got ' .. tostring(arg.cursor.uri)
        )
      end
    )
  end

  it('status.jujutsu lf sends cursor-form for badjuju.log.file', function()
    local captured, restore = capture_execute()
    local buf = setup_buffer('.jj/badjuju/status.jujutsu', {
      'STATUS:',
      '',
      'Working copy changes:',
      'M src/main.rs',
    })
    vim.api.nvim_win_set_cursor(0, { 4, 0 })

    local cb = find_callback(buf, 'lf')
    assert.is_not_nil(cb, 'expected callback for lf')
    cb()
    restore()

    assert.are.equal(1, #captured)
    assert.are.equal('badjuju.log.file', captured[1].command)
    local arg = captured[1].args[1]
    assert.is_table(arg.cursor, 'arg.cursor should be a table')
    assert.are.equal(3, arg.cursor.line, 'cursor line is 0-indexed (row 4 -> 3)')
    assert.is_truthy(arg.cursor.uri:match('/status%.jujutsu$'))
  end)

  for _, case in ipairs({
    { key = 's', server_command = 'badjuju.squash.commit' },
    { key = 'u', server_command = 'badjuju.unsquash' },
  }) do
    it(
      'status.jujutsu ' .. case.key .. ' sends cursor-form for ' .. case.server_command,
      function()
        local captured, restore = capture_execute()
        local buf = setup_buffer('.jj/badjuju/status.jujutsu', {
          'STATUS:',
          '',
          'Working copy changes:',
          'M src/main.rs',
        })
        -- Cursor on the M file line (line 4, 1-indexed).
        vim.api.nvim_win_set_cursor(0, { 4, 0 })

        local cb = find_callback(buf, case.key)
        assert.is_not_nil(cb, 'expected callback for ' .. case.key)
        cb()
        restore()

        assert.are.equal(1, #captured)
        assert.are.equal(case.server_command, captured[1].command)
        local arg = captured[1].args[1]
        assert.are.equal(3, arg.cursor.line, 'cursor line is 0-indexed (row 4 -> 3)')
        assert.is_truthy(arg.cursor.uri:match('/status%.jujutsu$'))
      end
    )
  end

  it('log.jujutsu <CR> sends cursor-form for badjuju.log', function()
    local captured, restore = capture_execute()
    local buf = setup_buffer('.jj/badjuju/log.jujutsu', {
      'REVSET: @',
      'JJ: Mutable: ancestors(reachable(@, mutable()))',
      '',
      '@  qpvuntsm 1234abcd',
    })
    -- Cursor on the JJ: shortcut line (line 2, 1-indexed).
    vim.api.nvim_win_set_cursor(0, { 2, 0 })

    local cb = find_callback(buf, '<CR>')
    assert.is_not_nil(cb, 'expected callback for <CR>')
    cb()
    restore()

    assert.are.equal(1, #captured)
    assert.are.equal('badjuju.log', captured[1].command)
    local arg = captured[1].args[1]
    assert.are.equal(1, arg.cursor.line, 'cursor line is 0-indexed (row 2 -> 1)')
    assert.is_truthy(arg.cursor.uri:match('/log%.jujutsu$'))
  end)

  it('squash buffer e sends cursor-form for badjuju.squash.edit_hunk', function()
    local captured, restore = capture_execute()
    local buf = setup_buffer('.jj/badjuju/squash/foo-bar.jujutsu', {
      'SELECTED:',
      '',
      'M src/main.rs',
      '@@ -1,1 +1,1 @@',
      '-old',
      '+new',
    })
    -- Cursor on the hunk body (line 5, 1-indexed).
    vim.api.nvim_win_set_cursor(0, { 5, 0 })

    local cb = find_callback(buf, 'e')
    assert.is_not_nil(cb, 'expected callback for e on squash buffer')
    cb()
    restore()

    assert.are.equal(1, #captured)
    assert.are.equal('badjuju.squash.edit_hunk', captured[1].command)
    local arg = captured[1].args[1]
    assert.is_table(arg.cursor, 'arg.cursor should be a table')
    assert.are.equal(4, arg.cursor.line, 'cursor line is 0-indexed (row 5 -> 4)')
    assert.is_truthy(
      arg.cursor.uri:match('/squash/foo%-bar%.jujutsu$'),
      'cursor uri should end in /squash/foo-bar.jujutsu, got ' .. tostring(arg.cursor.uri)
    )
  end)

  it('status.jujutsu e sends cursor-form for badjuju.edit', function()
    local captured, restore = capture_execute()
    local buf = setup_buffer('.jj/badjuju/status.jujutsu', {
      'STATUS:',
      '',
      'Working copy changes:',
      'M src/main.rs',
      '',
      'STACK:',
      '',
      '@  qpvuntsm 1234abcd',
    })
    -- Cursor on the @ commit header (line 8, 1-indexed).
    vim.api.nvim_win_set_cursor(0, { 8, 0 })

    local cb = find_callback(buf, 'e')
    assert.is_not_nil(cb, 'expected callback for e')
    cb()
    restore()

    assert.are.equal(1, #captured)
    assert.are.equal('badjuju.edit', captured[1].command)
    local arg = captured[1].args[1]
    assert.are.equal(7, arg.cursor.line)
    assert.is_truthy(arg.cursor.uri:match('/status%.jujutsu$'))
  end)
end)

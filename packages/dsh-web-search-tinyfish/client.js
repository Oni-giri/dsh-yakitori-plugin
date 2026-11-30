// Client half of the TinyFish bundle: a key panel on the Plugins page row for
// web-search-tinyfish. The key is stored in the credentials service under
// TINYFISH_API_KEY (the reference index.js reads by default); the page never
// reads it back.
window.__ModuleLoader__.load({
  id: '@yakitori/dsh-web-search-tinyfish',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const REF = 'TINYFISH_API_KEY';
    const ROW_KEY = '@yakitori/dsh-web-search-tinyfish#web-search-tinyfish';

    function KeyPanel({ credentials }) {
      const [configured, setConfigured] = React.useState(undefined);
      const [value, setValue] = React.useState('');
      const [busy, setBusy] = React.useState(false);
      const [message, setMessage] = React.useState('');

      const refresh = React.useCallback(async () => {
        const response = await credentials.describe([REF]);
        if (response.ok) setConfigured(response.value[REF]?.configured === true);
        else setMessage(response.error.message);
      }, [credentials]);

      React.useEffect(() => {
        refresh();
      }, [refresh]);

      const save = async () => {
        const secret = value.trim();
        if (secret.length === 0) return;
        setBusy(true);
        setMessage('');
        const response = await credentials.set(REF, secret);
        setBusy(false);
        if (response.ok) {
          setValue('');
          setMessage('Saved. The next search uses this key.');
          await refresh();
        } else {
          setMessage(response.error.message);
        }
      };

      const remove = async () => {
        setBusy(true);
        setMessage('');
        const response = await credentials.unset(REF);
        setBusy(false);
        if (response.ok) {
          setMessage('Removed.');
          await refresh();
        } else {
          setMessage(response.error.message);
        }
      };

      const status = configured === undefined ? 'checking…' : configured ? 'configured' : 'not set';

      return h('div', { style: { display: 'flex', flexDirection: 'column', gap: 8, padding: 12 } },
        h('div', null, `TinyFish API key (${REF}): ${status}`),
        h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
          h('input', {
            type: 'password',
            value,
            placeholder: 'Paste TinyFish API key',
            autoComplete: 'off',
            spellCheck: false,
            onChange: (event) => setValue(event.target.value),
            style: { flex: 1, minWidth: 0 },
          }),
          h('button', {
            type: 'button',
            disabled: busy || value.trim().length === 0,
            onClick: save,
          }, 'Save'),
          configured === true
            ? h('button', { type: 'button', disabled: busy, onClick: remove }, 'Remove')
            : null,
        ),
        message ? h('div', { role: 'status' }, message) : null,
      );
    }

    return {
      inject: ['slots', 'remote', 'remote.credentials'],
      apply(ctx) {
        const credentials = ctx.remote.credentials;
        ctx.slots.inject('plugins.row.config', () => ctx.slots.register(
          { name: 'plugins.row.config', key: ROW_KEY },
          (props) => props?.view === 'page'
            ? h(KeyPanel, { credentials })
            : h('span', null, `TinyFish API key: ${REF}`),
        ));
      },
    };
  },
});

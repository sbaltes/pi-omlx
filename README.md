# pi-omlx

A [pi](https://pi.dev) extension that registers [oMLX](https://github.com/jundot/omlx) servers as providers. pi reads
the models of each server from `GET /v1/models/status` of oMLX, with these fields of each model:

| oMLX field | pi model |
| --- | --- |
| `reasoning_levels` | The thinking levels that `/thinking` offers, and `reasoning` |
| `max_context_window` | `contextWindow` |
| `max_tokens` | `maxTokens` |
| `model_type` `vlm` | Image input |

A model in `models.json` gets none of these fields from the server, so pi offers it only the thinking level `off`, a
context of 128,000 tokens, and text input. oMLX still lets such a model think: without `reasoning_effort`, DeepSeek
V4.1 and Qwen4 think at their default effort.

pi sends a level as the top-level `reasoning_effort`, as the integrations of oMLX do, and `off` as
`reasoning_effort: "off"`, which oMLX turns into `enable_thinking: false`. A model without `off` among its levels always
thinks, and a model with only `on` gets `off` and `medium` through `chat_template_kwargs.enable_thinking`. oMLX leaves
hidden models and draft models out of the list.

## Configuration

`omlx.json` in the agent directory of pi, `~/.pi/agent/` by default, lists the servers:

```json
{
  "servers": [
    { "provider": "studio", "name": "oMLX on the Mac Studio", "baseUrl": "https://studio.example:8443/v1" },
    { "provider": "omlx", "name": "oMLX on this Mac", "baseUrl": "http://127.0.0.1:8000/v1" }
  ]
}
```

`provider` is the provider id in pi, as in `studio/<model>`. `auth.json` holds the API key of the server under that id,
which `/login <provider>` sets. A model in `models.json` under the same provider id replaces the model that the server
reports, so remove the server from `models.json` when you add it here. A running pi reads `models.json` again when it
opens `/model`, and the next `/reload` after that gives the current model the values of the server.

The extension reads the models of each server when pi loads it, for at most 5 s per server, so that the model of a
resumed session is found. pi refreshes the list in the background after the start and keeps the last list for a start
without the server.

## Install

```bash
pi install /path/to/pi-omlx
```

## Test

```bash
npm install
npm test
```

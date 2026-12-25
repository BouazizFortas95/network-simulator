**English** | [العربية](README.ar.md)

# Network Simulator

A 3D browser game that teaches office networking, from the first cable to a separate guest network. English and Arabic.

**[Play it in your browser](https://bouazizfortas95.github.io/network-simulator/)**

## Screenshots

![The example office](docs/screenshots/home.jpg)

| | |
| --- | --- |
| ![A failed test and its reason](docs/screenshots/repair.jpg) A failed test shows where it stopped and why | ![A Wi-Fi test on its way](docs/screenshots/wifi-test.jpg) A test travels the cables and the air |
| ![The rack close up](docs/screenshots/rack.jpg) Real sockets in the rack | ![The address explorer](docs/screenshots/academy.jpg) Address explorer |

<img src="docs/screenshots/mobile.jpg" width="280" alt="Phone layout"> <img src="docs/screenshots/ar/mobile.jpg" width="280" alt="Phone layout in Arabic">

## What you can do

| Mode | Content |
| --- | --- |
| Missions | 9 guided jobs: cables, subnet masks, DHCP, internet, DNS, Wi-Fi, fixed addresses, guest network, VLANs |
| Repairs | 10 faults, such as a bad cable, a wrong gateway, a duplicate address or a cable loop |
| Exam | 3 customers with a list of needs, a target time and a grade |
| Free lab | Build anything. The room is saved in your browser |
| Academy | 12 short topics and an address explorer that shows the bits |

## Run

    npm install
    npm run dev        # development server
    npm run build      # production files in dist/
    npm run preview    # serve the production build
    npm test           # network, mission, fault and translation tests

The production build must be opened through a web server, not as a local file.

## What is simulated

Everything runs inside the page. No real network traffic is sent.

Modelled: cables and socket types, switches, broadcast loops, VLANs, subnet masks, gateways, DHCP, DNS, Wi-Fi names and passwords, and guest isolation.

Simplified: the internet is one provider with one website, the router's own networks are always /24, address translation (NAT) is assumed and only explained in the academy, and ping times are calculated, not measured.

## Structure

| Folder | Purpose |
| --- | --- |
| `src/engine` | Pure network logic. `net.ts` (devices, cables, actions), `ping.ts` (addresses and tests), `ip.ts` (address arithmetic), `goals.ts` (mission steps), `content.ts` (missions, faults, exams), `score.ts` |
| `src/scene` | 3D room, devices, cables, camera |
| `src/ui` | Menus, device settings, test bar, academy |
| `src/i18n` | All text, `en.ts` and `ar.ts` |
| `src/store` | Game state, saved in the browser |
| `src/audio` | Synthesised sounds |

`apply(net, action)` never changes its input, and `ping(net, from, target)` only reads. The game, the "Show me" button and the tests all use these two functions.

## Adding a fault

Add an entry to `FAULTS` in `src/engine/content.ts`: `make` breaks the working office and `need` lists the tests that must succeed again. Then add its text to `en.ts` and `ar.ts`.

## License

[MIT](LICENSE)

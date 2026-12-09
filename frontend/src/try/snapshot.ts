// Real data captured from the PayOnce API; used only when the live read cannot answer, and labelled as a cached snapshot.
export const SNAP = {
 "roots": {
  "count": 39,
  "roots": [
   {
    "n": 39,
    "tree_size": 30908,
    "checkpoint": {
     "height": "51899554"
    },
    "anchor_tx": "0074e92301cd8a11f1ab3ea35ad48a7d8c2995f68031edb63a158674bb0ea089",
    "anchor_state": "finalized"
   },
   {
    "n": 38,
    "tree_size": 30784,
    "checkpoint": {
     "height": "51897795"
    },
    "anchor_tx": "75163871c5d1c1ab1fe4372ee84fb3d29f0caf9d030fc1c09c65836f7bbefdae",
    "anchor_state": "finalized"
   },
   {
    "n": 37,
    "tree_size": 30728,
    "checkpoint": {
     "height": "51897031"
    },
    "anchor_tx": "e90068a9467e55d21a057bddbbdebf7d5b5faefd34e7a96f763f556dabbf874e",
    "anchor_state": "finalized"
   },
   {
    "n": 36,
    "tree_size": 30718,
    "checkpoint": {
     "height": "51897001"
    },
    "anchor_tx": "f4cc6e747680ab9e15e26c55f96f7b30189e0c9650d3a4271420d6810ac25fc0",
    "anchor_state": "finalized"
   },
   {
    "n": 35,
    "tree_size": 30699,
    "checkpoint": {
     "height": "51896836"
    },
    "anchor_tx": "1260b44b5d6c374c2d5eac14daa21c43e4d5a4611f84219b1419ac74f738b909",
    "anchor_state": "finalized"
   },
   {
    "n": 34,
    "tree_size": 30694,
    "checkpoint": {
     "height": "51896790"
    },
    "anchor_tx": "eb1f763aa73d50a83a28b2c3d34d53fb1fb091d12c1d5b992d2d78708e5e717a",
    "anchor_state": "finalized"
   }
  ]
 },
 "pq": {
  "items": [
   {
    "at": "2026-12-09T23:22:57.217Z",
    "tx": "78b7ccf36b0522a059c079d6c369a2e198598830a0ced0e26f7886a3f8ba6b23",
    "seq": 30906,
    "name": "PayOnce Labs",
    "verdict": "MATCH"
   },
   {
    "at": "2026-12-09T22:24:20.649Z",
    "tx": "cfce4c70cfd9ddfebc4b59d1814ca6bdcc1cc42661ab522fe302c4df88183a55",
    "seq": 30784,
    "name": "PayOnce Labs",
    "verdict": "MATCH"
   },
   {
    "at": "2026-12-09T21:57:52.881Z",
    "tx": "f6d3b08ebb17cffd0c9df0f98650af5151ff9d2ea7e9847a646f39207e2e751f",
    "seq": 30713,
    "name": "PayOnce Labs",
    "verdict": "MATCH"
   },
   {
    "at": "2026-12-09T21:47:16.543Z",
    "tx": "fc0c6e9daa703e907ef36cd4e4dc4b9651f1b0d2169c1e5c093b28dcd955dfcc",
    "seq": 30681,
    "name": "PayOnce Labs",
    "verdict": "CLOSE_MATCH"
   },
   {
    "at": "2026-12-09T21:46:45.197Z",
    "tx": "9305a3598b6ab1c6c1df4b7644b269c3a5480fe200b197811474dc4394d9329c",
    "seq": 30680,
    "name": "PayOnce Labs",
    "verdict": "MATCH"
   },
   {
    "at": "2026-12-09T21:01:59.950Z",
    "tx": "a6d0e2a8747a9a1e036c7bee3d94ac098848ddb21f159a1c4d98734c8ef37008",
    "seq": 30565,
    "name": "PayOnce Labs",
    "verdict": "MATCH"
   },
   {
    "at": "2026-12-09T20:05:07.374Z",
    "tx": "5adc154406f53332a26b0aa5600faefff2f5aa992385d3fc479e6d07e368f25f",
    "seq": 30436,
    "name": "John Doe",
    "verdict": "MATCH"
   },
   {
    "at": "2026-12-09T19:51:05.660Z",
    "tx": "9f9ef339c361fd6745aab31a81c0f494ae41d2295cacff16810451a4ed04be5d",
    "seq": 30376,
    "name": "PayOnce Labs",
    "verdict": "CLOSE_MATCH"
   }
  ]
 },
 "attacks": {
  "passed": 41,
  "total": 41,
  "book": "<13173,0>",
  "attacks": [
   {
    "id": "changed-bank-details",
    "title": "Payee details changed after the invoice was issued, then the old invoice is paid",
    "got": "-31 PayeeChanged",
    "pass": true,
    "refused": true
   },
   {
    "id": "not-mature",
    "title": "Pay a freshly bound impostor during the cooling-off",
    "got": "-29 PayeeNotMature",
    "pass": true,
    "refused": true
   },
   {
    "id": "pay-twice-sent",
    "title": "A second payment really sent",
    "got": "-5 WrongStatus",
    "pass": true,
    "refused": true
   },
   {
    "id": "lookalike-name",
    "title": "Invoice names the payee \"PayOnce Lab\" (one letter off)",
    "got": "CLOSE_MATCH not payable",
    "pass": true,
    "refused": true
   },
   {
    "id": "impostor-account-check",
    "title": "Real name claimed by the impostor account",
    "got": "UNVERIFIED",
    "pass": true,
    "refused": true
   },
   {
    "id": "tampered-pq-record",
    "title": "Change the payee inside a post-quantum payment record",
    "got": "record rejected",
    "pass": true,
    "refused": true
   }
  ]
 }
} as const

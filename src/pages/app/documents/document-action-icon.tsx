const paths = {
  open: 'M3 12Q12 -2 21 12Q12 26 3 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  edit: 'm4 16 12-12 4 4-12 12H4v-4Zm10-10 4 4',
  folder: 'M3 5h7l2 3h9v12H3Z',
  access: 'M5 10h14v11H5ZM8 10V7a4 4 0 0 1 8 0v3m-4 4v3',
  assign: 'M9 5H5v16h14V5h-4M9 3h6v4H9Zm0 11 2 2 4-4',
  remove: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15m-8 4v7m4-7v7',
  restore: 'M3 5v6h6M3 11a9 9 0 1 1 2 7',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v6h16v-6',
  pin: 'm14 3 7 7-3 1-4 4-1 5-9-9 5-1 4-4zM3 21l5-5',
}

export default function DocumentActionIcon({ name }: { name: keyof typeof paths }) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} />
  </svg>
}

export default function (conn, evDB) {
  conn.ev.on("lid-mapping.update", ({ pn, lid }) => {
    evDB.insert("lidMapping", {
      pn,
      lid,
      createdAt: Date.now(),
    });
  });
}

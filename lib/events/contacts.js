export default function (conn, evDB) {
  conn.ev.on("contacts.upsert", (contacts) => {
    for (let c of contacts) {
      evDB.insert("contacts", {
        id: c.id,
        phoneNumber: c.phoneNumber,
        name: c.name,
        notify: c.notify,
        verifiedName: c.verifiedName,
        isContacts: 1,
      });
    }
  });

  conn.ev.on("contacts.update", (contacts) => {
    for (let c of contacts) {
      const contact = evDB
        .query("SELECT * FROM contacts WHERE id = ?")
        .get(c.id);

      if (!contact) {
        evDB.insert("contacts", {
          id: c.id,
          phoneNumber: c.phoneNumber,
          name: c.name,
          notify: c.notify,
          verifiedName: c.verifiedName,
          isContacts: 0,
        });
      } else {
        evDB.update(
          "contacts",
          {
            notify: c.notify,
            verifiedName: c.verifiedName,
          },
          "id= ?",
          c.id,
        );
      }
    }
  });
}

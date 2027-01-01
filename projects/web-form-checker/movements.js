(function () {
  "use strict";

  const movements = [
    {
      id: "pushups", name: "Push-ups", note: "Phone on the floor, side on",
      frame: "One whole arm and your hips",
      rep: "Hold the top for a second so it learns your reach. Then all the way down, and arms straight again.",
      photo: "assets/pushup.webp"
    },
    {
      id: "squats", name: "Squats", note: "Phone at hip height, side on",
      frame: "Hip, knee and ankle",
      rep: "Stand tall, sit until your knees are well bent, stand tall again.",
      photo: "assets/squat-barbell.webp"
    },
    {
      id: "pullups", name: "Pull-ups", note: "Phone far enough back to see your hips",
      frame: "Hands, shoulders and hips",
      rep: "Dead hang, pull until your shoulders rise, back to a dead hang.",
      photo: "assets/pullup-bar.webp"
    },
    {
      id: "planks", name: "Planks", note: "Low side view, elbows to ankles",
      frame: "Shoulder, elbow, hip, knee and ankle",
      hold: "Face sideways and balance on your forearms and toes. Keep your body straight and your hips and knees off the floor.",
      photo: "https://gymnation.com/media/jpbjzofv/plank2.webp?width=956&height=675&v=1dc6811f05c8440&quality=75"
    },
    {
      id: "lunges", name: "Lunges", note: "Side view with room to step forward",
      frame: "Both hips, knees and ankles",
      rep: "Stand tall, step forward, bend both knees and step back to standing. Each lead leg counts separately.",
      photo: "https://www.trainheroic.com/wp-content/uploads/2022/09/AdobeStock_244171985-TH.jpg"
    },
    {
      id: "jacks", name: "Jumping jacks", note: "Face the camera, hands and feet in frame",
      frame: "Both wrists, shoulders, hips and ankles",
      rep: "Start with feet together and arms down. Jump wide with hands overhead, then return.",
      photo: "https://hips.hearstapps.com/hmg-prod/images/portrait-of-barechested-muscular-man-practicing-royalty-free-image-1663776097.jpg?crop=0.668xw:1.00xh;0,0&resize=1200:*"
    },
    {
      id: "bridges", name: "Glute bridges", note: "Phone on the floor, side on",
      frame: "Shoulder, hip, knee and ankle",
      rep: "Lie on your back with knees bent. Raise your hips until shoulders, hips and knees line up, then lower.",
      photo: "https://experiencelife.lifetime.life/wp-content/uploads/2018/10/nov16-bid-bridge.jpg"
    },
    {
      id: "wallsits", name: "Wall sits", note: "Side view beside a wall",
      frame: "Shoulder, hip, knee and ankle",
      hold: "Rest your back against a wall. The timer checks for an upright torso and level thighs, not wall contact.",
      photo: "https://res.cloudinary.com/ggus-dev/image/private/s--SnBjl6J6--/c_auto,g_auto,w_1024,h_1024/v1/25fcf1e9/blog-wall-sit.webp"
    }
  ];

  const list = document.getElementById("movement-list");
  const setup = document.getElementById("setup-list");
  const limit = list?.dataset.limit;
  const visible = limit ? movements.slice(0, Number(limit)) : movements;

  if (setup) {
    setup.replaceChildren();
    for (const { name, note, frame, rep, hold } of visible) {
      const row = setup.insertRow();
      row.tabIndex = 0;
      row.innerHTML = `<th scope="row">${name}</th>
        ${limit ? "" : `<td data-label="Phone position">${note}</td>`}
        <td data-label="Keep in frame">${frame}</td>
        <td data-label="${hold ? "Hold" : "One rep is"}">${hold || rep}</td>`;
    }
  }

  if (!list) return;
  for (const { id, name, note, photo } of visible) {
    const item = document.createElement("li");
    const control = document.createElement("button");
    control.type = "button";
    control.setAttribute("aria-describedby", "quick-note");
    control.className = "movement";
    control.dataset.exercise = id;
    control.innerHTML = `<span class="movement-name">${name}</span><span class="movement-note">${note}</span>`;

    const image = new Image(400, 300);
    image.alt = "";
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    image.addEventListener("error", () => {
      console.warn(`Photo unavailable for ${name}. Showing the movement guide.`);
      image.src = `assets/guide-${id}.webp`;
    }, { once: true });
    image.src = photo;
    control.append(image);
    item.append(control);
    list.append(item);
  }
})();

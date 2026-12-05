// Fixture engine: reads the map the way the real studio must, and does nothing else.
var Repo3D = {
  boot: function () {
    var map = JSON.parse(document.getElementById('repo-map').textContent);
    var stage = document.getElementById('stage');
    stage.setAttribute('data-nodes', String(map.nodes.length));
    stage.setAttribute('data-three', typeof THREE === 'undefined' ? 'no' : 'yes');
    var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    stage.appendChild(svg);
  }
};

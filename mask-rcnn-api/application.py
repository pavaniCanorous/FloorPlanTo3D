import os
import PIL
import numpy
import skimage.color

from numpy import expand_dims
from mrcnn.config import Config
from mrcnn.model import MaskRCNN, mold_image
import json
from flask import Flask, request, jsonify
import tensorflow as tf
import keras.backend as K
import sys

from flask_cors import CORS

ROOT_DIR = os.path.abspath("./")
WEIGHTS_FOLDER = "./weights"
WEIGHTS_FILE_NAME = 'maskrcnn_15_epochs.h5'

sys.path.append(ROOT_DIR)

application = Flask(__name__)
CORS(application, resources={r"/*": {"origins": "*"}})


class PredictionConfig(Config):
    NAME = "floorPlan_cfg"
    NUM_CLASSES = 1 + 3
    GPU_COUNT = 1
    IMAGES_PER_GPU = 1


# ── Load model at module level (before Flask reloader can interfere) ──────────
print('==============loading model=========')
cfg = PredictionConfig()
model_folder_path = os.path.join(ROOT_DIR, "mrcnn")
weights_path = os.path.join(WEIGHTS_FOLDER, WEIGHTS_FILE_NAME)

_model = MaskRCNN(mode='inference', model_dir=model_folder_path, config=cfg)
_model.load_weights(weights_path, by_name=True)
_model.keras_model._make_predict_function()   # pre-compile in this session

_graph = tf.get_default_graph()
_session = K.get_session()                    # capture the Keras session
print('==============model ready=========')


# ── Helpers ───────────────────────────────────────────────────────────────────

def myImageLoader(imageInput):
    image = numpy.asarray(imageInput)
    if image.ndim != 3:
        image = skimage.color.gray2rgb(image)
    if image.shape[-1] == 4:
        image = image[..., :3]
    h, w = image.shape[:2]
    return image, w, h


def getClassNames(classIds):
    names = {1: 'wall', 2: 'window', 3: 'door'}
    return [{'name': names.get(c, 'unknown')} for c in classIds]


def normalizePoints(bbx, classNames):
    result = []
    doorCount = 0
    doorDifference = 0
    for i, bb in enumerate(bbx):
        if classNames[i] == 3:
            doorCount += 1
            doorDifference += max(abs(bb[3] - bb[1]), abs(bb[2] - bb[0]))
        result.append([bb[0], bb[1], bb[2], bb[3]])
    averageDoor = (doorDifference / doorCount) if doorCount > 0 else 1.0
    return result, averageDoor


def turnSubArraysToJson(objectsArr):
    return [{'x1': o[1], 'y1': o[0], 'x2': o[3], 'y2': o[2]} for o in objectsArr]


# ── Route ─────────────────────────────────────────────────────────────────────

@application.route('/', methods=['POST'])
def prediction():
    imagefile = PIL.Image.open(request.files['image'].stream)
    image, w, h = myImageLoader(imagefile)
    scaled_image = mold_image(image, cfg)
    sample = expand_dims(scaled_image, 0)

    with _graph.as_default():
        with _session.as_default():
            r = _model.detect(sample, verbose=0)[0]

    bbx = r['rois'].tolist()
    temp, averageDoor = normalizePoints(bbx, r['class_ids'])
    temp = turnSubArraysToJson(temp)

    return jsonify({
        'points':      temp,
        'classes':     getClassNames(r['class_ids']),
        'Width':       w,
        'Height':      h,
        'averageDoor': averageDoor,
    })


if __name__ == '__main__':
    print('===========starting server==========')
    # threaded=False: single-threaded so TF session is never shared across threads
    # use_reloader=False: prevents the double-process reloader from losing the session
    application.run(host='0.0.0.0', port=5000,
                    debug=False,
                    threaded=False,
                    use_reloader=False)

import traceback

try:
    import face_recognition
    print('OK: face_recognition imported')
except Exception as e:
    print('IMPORT_FAILED')
    traceback.print_exc()
    print('\nError repr:\n', repr(e))
